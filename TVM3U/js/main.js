var listaCanales = [];
var indiceSeleccionado = 0;
var indiceReproduciendo = 0; // Rastrea el canal que suena actualmente
var currentEpgRequestId = 0; // Control para evitar conflictos de respuestas lentas
var listaVisible = true;

// URLs
var URL_GITHUB_M3U = "https://raw.githubusercontent.com/josethwert/TVM3U-Player/main/TVM3U/Lista/custom_url.m3u";
var URL_PROXY_M3U = "https://api.allorigins.win/raw?url=" + encodeURIComponent(URL_GITHUB_M3U);
var RUTA_LOCAL_M3U = "Lista/custom_url.m3u";

// Variables para salida
var contadorSalir = 0;
var temporizadorSalir = null;
var osdTimeout = null;

// Indica si actualmente estamos usando el reproductor Dailymotion
var reproduciendoDailymotion = false;

// Variables de diagnóstico / fallback local Dailymotion
var ultimoMasterDailymotion = "";
var ultimoVideoIdDailymotion = "";

// ======================================================
// INICIO
// ======================================================

window.onload = function () {
    inicializarReproductorHTML();
    crearConsolaEnPantalla();
    registrarTeclasTizen();

    // 1. Cargar lista local
    cargarListaLocal();

    // 2. Sincronizar desde GitHub
    sincronizarListaDesdeGitHub();

    document.addEventListener("keydown", manejarTeclado);
};


// ======================================================
// INICIALIZAR REPRODUCTOR
// ======================================================

function inicializarReproductorHTML() {
    crearReproductorAVPlay();
}


// ======================================================
// CREAR REPRODUCTOR AVPLAY
// ======================================================

function crearReproductorAVPlay() {
    var wrapper = document.getElementById("media-player-wrapper");

    if (!wrapper) {
        return;
    }

    reproduciendoDailymotion = false;

    if (typeof webapis !== "undefined" && webapis.avplay) {

        wrapper.innerHTML =
            '<object id="avplayer" ' +
            'type="application/avplayer" ' +
            'style="width:100%; height:100%;"></object>';

    } else {

        wrapper.innerHTML =
            '<video id="htmlvideo" ' +
            'style="width:100%; height:100%; background:#000;" ' +
            'controls autoplay></video>';
    }
}


// ======================================================
// DETECTAR DAILYMOTION
// ======================================================

function esDailymotion(url) {

    if (!url) {
        return false;
    }

    return /(?:https?:\/\/)?(?:www\.)?dailymotion\.com\/(?:video|embed\/video)\/[a-zA-Z0-9]+/i.test(url);
}


// ======================================================
// OBTENER ID DE DAILYMOTION
// ======================================================

function obtenerIdDailymotion(url) {

    if (!url) {
        return null;
    }

    var coincidencia = url.match(
        /dailymotion\.com\/(?:video|embed\/video)\/([a-zA-Z0-9]+)/i
    );

    if (coincidencia && coincidencia[1]) {
        return coincidencia[1];
    }

    return null;
}


// ======================================================
// CREAR REPRODUCTOR DAILYMOTION
// ======================================================

function reproducirDailymotion(videoId) {

    var wrapper = document.getElementById("media-player-wrapper");

    if (!wrapper || !videoId) {
        console.error("No se pudo crear el reproductor Dailymotion.");
        return;
    }

    console.log("Dailymotion detectado. Video ID:", videoId);
    detenerAVPlay();

    reproduciendoDailymotion = true;

    var urlDailymotion =
        "https://dailymotion.com/embed/video/" +
        videoId +
        "?ui-highlight" +
        "&start" +
        "&endscreen-enable=0" +
        "&controls=1" +
        "&mute=0" +
        "&ui-start-screen-info=0" +
        "&ui-logo=0" +
        "&autoplay=1";

    console.log("Abriendo reproductor Dailymotion:", urlDailymotion);

    wrapper.innerHTML = "";

    var iframe = document.createElement("iframe");
    iframe.id = "dailymotion-player";
    iframe.src = urlDailymotion;
    iframe.style.position = "absolute";
    iframe.style.top = "0";
    iframe.style.left = "0";
    iframe.style.width = "100%";
    iframe.style.height = "100%";
    iframe.style.border = "0";
    iframe.style.margin = "0";
    iframe.style.padding = "0";
    iframe.style.backgroundColor = "#000";
    iframe.setAttribute("allow", "autoplay; fullscreen; picture-in-picture");
    iframe.setAttribute("allowfullscreen", "true");
    iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    iframe.setAttribute("frameborder", "0");

    wrapper.appendChild(iframe);
}


// ======================================================
// DETENER AVPLAY
// ======================================================

function detenerAVPlay() {

    try {
        if (typeof webapis !== "undefined" && webapis.avplay) {
            try {
                webapis.avplay.stop();
            } catch (e1) {
                console.log("AVPlay stop:", e1);
            }

            try {
                webapis.avplay.close();
            } catch (e2) {
                console.log("AVPlay close:", e2);
            }
        }
    } catch (e) {
        console.error("Error deteniendo AVPlay:", e);
    }
}


// ======================================================
// VOLVER DE DAILYMOTION A AVPLAY
// ======================================================

function prepararAVPlay() {

    var wrapper = document.getElementById("media-player-wrapper");

    if (!wrapper) {
        return;
    }

    if (reproduciendoDailymotion) {
        console.log("Cerrando reproductor Dailymotion.");
        wrapper.innerHTML = "";
        reproduciendoDailymotion = false;
    }

    if (typeof webapis !== "undefined" && webapis.avplay) {
        wrapper.innerHTML =
            '<object id="avplayer" ' +
            'type="application/avplayer" ' +
            'style="width:100%; height:100%;"></object>';
    } else {
        wrapper.innerHTML =
            '<video id="htmlvideo" ' +
            'style="width:100%; height:100%; background:#000;" ' +
            'controls autoplay></video>';
    }
}


// ======================================================
// TECLAS TIZEN
// ======================================================

function registrarTeclasTizen() {

    try {
        if (typeof tizen !== "undefined" && tizen.tvinputdevice) {
            tizen.tvinputdevice.registerKey("MediaPlay");
            tizen.tvinputdevice.registerKey("MediaStop");
            tizen.tvinputdevice.registerKey("MediaPause");
            tizen.tvinputdevice.registerKey("ChannelUp");
            tizen.tvinputdevice.registerKey("ChannelDown");
            tizen.tvinputdevice.registerKey("Return");
        }
    } catch (e) {
        console.log("No es un entorno Tizen nativo:", e);
    }
}


// ======================================================
// CARGAR LISTA LOCAL
// ======================================================

function cargarListaLocal() {

    var xhr = new XMLHttpRequest();
    xhr.open("GET", RUTA_LOCAL_M3U, true);

    xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) {
            if (xhr.status === 200 || xhr.status === 0) {
                listaCanales = parsearM3U(xhr.responseText);
                renderizarCanales(listaCanales);

                if (listaVisible && listaCanales.length > 0) {
                    mostrarOSD(indiceSeleccionado + 1, listaCanales[indiceSeleccionado].nombre);
                }

                console.log("Lista local cargada correctamente.");
            }
        }
    };

    xhr.send();
}


// ======================================================
// SINCRONIZAR GITHUB
// ======================================================

function sincronizarListaDesdeGitHub() {

    var timestamp = new Date().getTime();
    var urlFinal = URL_GITHUB_M3U + "?t=" + timestamp;

    if (window.fetch) {
        fetch(urlFinal, { cache: "reload" })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error("HTTP Status " + response.status);
                }
                return response.text();
            })
            .then(function (data) {
                procesarYActualizarLista(data, "GitHub Directo (Fetch)");
            })
            .catch(function (err) {
                console.warn("Falló Fetch directo. Intentando vía Proxy CORS:", err);
                descargarViaProxy(timestamp);
            });
    } else {
        descargarViaXHR(urlFinal, timestamp);
    }
}


// ======================================================
// DESCARGAR MEDIANTE PROXY
// ======================================================

function descargarViaProxy(timestamp) {

    var urlProxy = URL_PROXY_M3U + "&t=" + timestamp;

    if (window.fetch) {
        fetch(urlProxy, { cache: "no-store" })
            .then(function (res) { return res.text(); })
            .then(function (data) {
                procesarYActualizarLista(data, "GitHub vía Proxy");
            })
            .catch(function (e) {
                console.error("Error definitivo al descargar desde GitHub:", e);
            });
    } else {
        descargarViaXHR(urlProxy, timestamp);
    }
}


// ======================================================
// DESCARGAR XHR
// ======================================================

function descargarViaXHR(targetUrl, timestamp) {

    var xhr = new XMLHttpRequest();
    xhr.open("GET", targetUrl, true);
    xhr.setRequestHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    xhr.setRequestHeader("Pragma", "no-cache");
    xhr.setRequestHeader("Expires", "0");

    xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) {
            if (xhr.status === 200 && xhr.responseText) {
                procesarYActualizarLista(xhr.responseText, "GitHub (XHR)");
            } else {
                console.warn("Error XHR TV Status:", xhr.status);
            }
        }
    };

    xhr.send();
}


// ======================================================
// PROCESAR LISTA
// ======================================================

function procesarYActualizarLista(contenidoM3U, fuente) {

    var canalesNuevos = parsearM3U(contenidoM3U);

    if (canalesNuevos && canalesNuevos.length > 0) {
        listaCanales = canalesNuevos;

        if (indiceSeleccionado >= listaCanales.length) {
            indiceSeleccionado = 0;
        }

        renderizarCanales(listaCanales);
        actualizarSeleccionVisual();

        console.log("¡Lista actualizada con éxito en la TV desde: " + fuente + "!");
    } else {
        console.warn("La lista descargada desde " + fuente + " estaba vacía o con formato inválido.");
    }
}


// ======================================================
// PARSEAR M3U
// ======================================================

function parsearM3U(m3uContent) {
    var lineas = m3uContent.split(/\r?\n/);
    var canales = [];

    var nombreCanal = "";
    var programaActual = "";
    var tvgName = "";

    var userAgentTemporal = "";
    var refererTemporal = "";
    var networkCachingTemporal = "";

    for (var i = 0; i < lineas.length; i++) {
        var linea = lineas[i].trim();

        if (!linea) continue;

        if (linea.startsWith("#EXTINF:")) {
            var matchTvgName = linea.match(/tvg-name="([^"]+)"/i);
            tvgName = matchTvgName ? matchTvgName[1] : "";

            var partes = linea.split(",");
            var tituloCompleto = partes.slice(1).join(",").trim();

            if (tituloCompleto.indexOf(" - ") !== -1) {
                var subPartes = tituloCompleto.split(" - ");
                nombreCanal = subPartes[0].trim();
                programaActual = subPartes.slice(1).join(" - ").trim();
            } else {
                nombreCanal = tvgName || tituloCompleto;
                programaActual = tituloCompleto;
            }
        } else if (linea.startsWith("#EXTVLCOPT:http-user-agent=")) {
            userAgentTemporal = linea.substring("#EXTVLCOPT:http-user-agent=".length).trim();
        } else if (linea.startsWith("#EXTVLCOPT:http-referrer=")) {
            refererTemporal = linea.substring("#EXTVLCOPT:http-referrer=".length).trim();
        } else if (linea.startsWith("#EXTVLCOPT:network-caching=")) {
            networkCachingTemporal = linea.substring("#EXTVLCOPT:network-caching=".length).trim();
        } else if (!linea.startsWith("#")) {
            canales.push({
                nombre: nombreCanal || ("Canal " + (canales.length + 1)),
                programa: programaActual || "Transmisión en vivo",
                url: linea,
                userAgent: userAgentTemporal,
                referer: refererTemporal,
                networkCaching: networkCachingTemporal
            });

            nombreCanal = "";
            programaActual = "";
            tvgName = "";
            userAgentTemporal = "";
            refererTemporal = "";
            networkCachingTemporal = "";
        }
    }

    return canales;
}


// ======================================================
// RENDERIZAR CANALES
// ======================================================

function renderizarCanales(canales) {
    var ul = document.getElementById("playlist");

    if (!ul) {
        return;
    }

    ul.innerHTML = "";

    if (canales.length === 0) {
        ul.innerHTML = "<li style='padding:10px;'>No se encontraron canales.</li>";
        return;
    }

    canales.forEach(function (canal, index) {
        var li = document.createElement("li");
        var numCanal = index + 1;
        var numFormateado = (numCanal < 10 ? "0" : "") + numCanal;

        li.innerText = numFormateado + " - " + canal.nombre;
        li.setAttribute("data-index", index);

        if (index === indiceSeleccionado) {
            li.classList.add("selected");
        }

        li.onclick = function () {
            indiceSeleccionado = index;
            actualizarSeleccionVisual();
            reproducirCanal(canal.url);
            ocultarLista();
        };

        ul.appendChild(li);
    });
}


// ======================================================
// TECLADO
// ======================================================

function manejarTeclado(e) {

    var keyCode = e.keyCode;
    console.log("Tecla presionada KeyCode:", keyCode);

    // Alternar consola en pantalla en Tizen (Info / Tools / F12 en PC)
    if (keyCode === 457 || keyCode === 10182 || keyCode === 123) {
        toggleConsolaEnPantalla();
        e.preventDefault();
        return;
    }

    // Canal siguiente
    if (keyCode === 427 || keyCode === 33) {
        cambiarCanalRelativo(1);
        e.preventDefault();
        return;
    }

    // Canal anterior
    if (keyCode === 428 || keyCode === 34) {
        cambiarCanalRelativo(-1);
        e.preventDefault();
        return;
    }

    // RETURN
    if (keyCode === 10009) {
        if (!listaVisible) {
            manejadorSalidaTriplePulsacion();
        } else {
            ocultarLista();
        }
        return;
    }

    // LISTA VISIBLE
    if (listaVisible) {
        if (keyCode === 38) {
            if (indiceSeleccionado > 0) {
                indiceSeleccionado--;
                actualizarSeleccionVisual();
            }
        } else if (keyCode === 40) {
            if (indiceSeleccionado < listaCanales.length - 1) {
                indiceSeleccionado++;
                actualizarSeleccionVisual();
            }
        } else if (keyCode === 13) {
            if (listaCanales[indiceSeleccionado]) {
                reproducirCanal(listaCanales[indiceSeleccionado].url);
                ocultarLista();
            }
        } else if (keyCode === 27) {
            ocultarLista();
        }
    } else {
        if (keyCode === 38 || keyCode === 40 || keyCode === 13 || keyCode === 27) {
            mostrarLista();
        }
    }
}


// ======================================================
// MOSTRAR/OCULTAR LISTA
// ======================================================

function mostrarLista() {
    var list = document.getElementById("channel-list");
    if (list) {
        list.classList.remove("hidden");
        listaVisible = true;

        if (osdTimeout) {
            clearTimeout(osdTimeout);
        }

        if (listaCanales.length > 0 && listaCanales[indiceReproduciendo]) {
            var c = listaCanales[indiceReproduciendo];
            mostrarOSD(indiceReproduciendo + 1, c.nombre, c.programa || "Transmisión en vivo", c.horario || "", c.siguiente || "");
        }
    }
}

function ocultarLista() {
    var list = document.getElementById("channel-list");
    if (list) {
        list.classList.add("hidden");
        listaVisible = false;

        if (osdTimeout) {
            clearTimeout(osdTimeout);
        }
        osdTimeout = setTimeout(function () {
            var banner = document.getElementById("osd-banner");
            if (banner) {
                banner.classList.remove("show");
            }
        }, 4000);
    }
}


// ======================================================
// ACTUALIZAR SELECCIÓN
// ======================================================

function actualizarSeleccionVisual() {

    var elementos = document.querySelectorAll("#playlist li");

    elementos.forEach(function (el, idx) {
        if (idx === indiceSeleccionado) {
            el.classList.add("selected");
            el.scrollIntoView({ block: "nearest" });
        } else {
            el.classList.remove("selected");
        }
    });
}


// ======================================================
// REPRODUCIR CANAL
// ======================================================

function reproducirCanal(streamUrl) {
    console.log("Reproduciendo:", streamUrl);

    indiceReproduciendo = indiceSeleccionado;

    var canalActual = listaCanales[indiceReproduciendo];
    var userAgentCustom = "";

    if (canalActual) {
        canalActual.programa = "Transmisión en vivo";
        canalActual.horario = "";
        userAgentCustom = canalActual.userAgent || "";

        mostrarOSD(indiceReproduciendo + 1, canalActual.nombre, "Cargando programa...", "");
        obtenerProgramaActualParaCanal(streamUrl);
    }

    if (esDailymotion(streamUrl)) {
        var videoId = obtenerIdDailymotion(streamUrl);
        if (videoId) {
            obtenerStreamDailymotion(videoId);
            return;
        }
    }

    lanzarAVPlay(streamUrl, userAgentCustom, { esFallbackLocal: false, idxOrigen: indiceReproduciendo });
}


// ======================================================
// OSD
// ======================================================

function mostrarOSD(numeroCanal, nombreCanal, nombrePrograma, horarioTexto, siguienteTexto) {
    var banner = document.getElementById("osd-banner");
    var numEl = document.getElementById("osd-number");
    var titleEl = document.getElementById("osd-title");
    var programEl = document.getElementById("osd-program");

    if (!banner || !numEl || !titleEl) {
        return;
    }

    var numFormateado = (numeroCanal < 10 ? "0" : "") + numeroCanal;
    numEl.innerText = numFormateado;
    titleEl.innerText = nombreCanal;

    if (programEl) {
        var contenidoHtml = nombrePrograma;

        if (horarioTexto) {
            contenidoHtml += '<br><span style="font-size: 15px; color: #888;">' + horarioTexto + '</span>';
        }

        if (siguienteTexto) {
            contenidoHtml += '<br><span style="font-size: 14px; color: #aaa; margin-top: 4px; display: inline-block;">Próximo: ' + siguienteTexto + '</span>';
        }

        programEl.innerHTML = contenidoHtml;
    }

    banner.classList.add("show");

    if (osdTimeout) {
        clearTimeout(osdTimeout);
    }

    if (!listaVisible) {
        osdTimeout = setTimeout(function () {
            banner.classList.remove("show");
        }, 4000);
    }
}


// ======================================================
// CAMBIAR CANAL
// ======================================================

function cambiarCanalRelativo(direccion) {

    if (listaCanales.length === 0) {
        return;
    }

    var nuevoIndice = indiceSeleccionado + direccion;

    if (nuevoIndice < 0) {
        nuevoIndice = listaCanales.length - 1;
    } else if (nuevoIndice >= listaCanales.length) {
        nuevoIndice = 0;
    }

    indiceSeleccionado = nuevoIndice;
    actualizarSeleccionVisual();
    reproducirCanal(listaCanales[indiceSeleccionado].url);
}


// ======================================================
// SALIDA TRIPLE
// ======================================================

function manejadorSalidaTriplePulsacion() {

    contadorSalir++;
    clearTimeout(temporizadorSalir);

    temporizadorSalir = setTimeout(function () {
        contadorSalir = 0;
    }, 1500);

    if (contadorSalir === 1) {
        console.log("Presiona 2 veces más para salir.");
    } else if (contadorSalir === 2) {
        console.log("Presiona 1 vez más para salir.");
    } else if (contadorSalir >= 3) {
        console.log("Cerrando la aplicación...");
        if (window.tizen && window.tizen.application) {
            tizen.application.getCurrentApplication().exit();
        }
    }
}


// ======================================================
// AUDIO Y FALLBACK LOCAL DAILYMOTION (SIN SERVIDOR)
// ======================================================

function activarPistaAudioAVPlay() {
    try {
        if (typeof webapis === "undefined" || !webapis.avplay) return false;
        var tracks = webapis.avplay.getTotalTrackInfo() || [];
        for (var i = 0; i < tracks.length; i++) {
            if (tracks[i].type === "SOUND") {
                webapis.avplay.setSelectTrack("SOUND", tracks[i].index);
                console.log("Audio AVPlay activado en índice:", tracks[i].index);
                return true;
            }
        }
    } catch (e) {
        console.log("Error seleccionando audio AVPlay:", e);
    }
    return false;
}

function extraerVarianteLocalDesdeM3U8(textoM3U8, baseUrl) {
    if (!textoM3U8) return null;
    var lineas = textoM3U8.split(/\r?\n/);
    var mejorVariante = null;
    var audioUri = null;

    for (var i = 0; i < lineas.length; i++) {
        var linea = lineas[i].trim();
        if (linea.indexOf("#EXT-X-MEDIA:") === 0 && linea.indexOf("TYPE=AUDIO") !== -1) {
            var matchUri = linea.match(/URI="([^"]+)"/);
            if (matchUri && matchUri[1] && !audioUri) {
                audioUri = matchUri[1];
            }
        } else if (linea.indexOf("#EXT-X-STREAM-INF:") === 0) {
            var siguiente = (lineas[i + 1] || "").trim();
            if (siguiente && siguiente.indexOf("#") !== 0) {
                if (!mejorVariante || linea.indexOf("720") !== -1 || linea.indexOf("480") !== -1) {
                    mejorVariante = siguiente;
                }
            }
        }
    }

    var elegida = mejorVariante || audioUri;
    if (!elegida) return null;

    try {
        return new URL(elegida, baseUrl).href;
    } catch (e) {
        return elegida;
    }
}

function reintentarDailymotionLocal(urlFallida, reintentoHecho, idxEsperado) {
    if (reintentoHecho) return;
    if (typeof idxEsperado === "number" && idxEsperado !== indiceReproduciendo) return;
    if (!urlFallida || urlFallida.indexOf("cdndirector.dailymotion.com") === -1) return;

    console.warn("Fallback local DM: leyendo manifiesto desde la app...");

    fetch(urlFallida, { cache: "no-store" })
        .then(function (res) {
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.text();
        })
        .then(function (m3u8Text) {
            if (typeof idxEsperado === "number" && idxEsperado !== indiceReproduciendo) return;
            var varianteUrl = extraerVarianteLocalDesdeM3U8(m3u8Text, urlFallida);
            if (!varianteUrl) {
                console.error("Fallback local DM: sin variante utilizable");
                return;
            }
            console.log("Fallback local DM URL:", varianteUrl);
            lanzarAVPlay(varianteUrl, "", { esFallbackLocal: true, idxOrigen: idxEsperado });
        })
        .catch(function (err) {
            console.error("Fallback local DM falló:", err);
        });
}


// ======================================================
// LANZAR AVPLAY
// ======================================================

function lanzarAVPlay(urlFinal, userAgentCustom, opciones) {
    prepararAVPlay();

    opciones = opciones || {};
    var idxActivo = (typeof opciones.idxOrigen === "number")
        ? opciones.idxOrigen
        : ((typeof indiceReproduciendo === "number") ? indiceReproduciendo : indiceSeleccionado);
    var canalActual = listaCanales[idxActivo];
    var nombreCanal = canalActual ? canalActual.nombre : "Canal";
    var esFallbackLocal = Boolean(opciones.esFallbackLocal);

    mostrarOSD(idxActivo + 1, nombreCanal, "Cargando programa...");

    if (typeof webapis !== "undefined" && webapis.avplay) {
        try {
            webapis.avplay.stop();
            webapis.avplay.close();
        } catch (e1) {
            console.log("Limpieza de AVPlay:", e1);
        }

        try {
            console.log("AVPlay open:", urlFinal);
            webapis.avplay.open(urlFinal);
            webapis.avplay.setDisplayRect(0, 0, window.innerWidth || 1920, window.innerHeight || 1080);

            if (userAgentCustom) {
                try {
                    webapis.avplay.setStreamingProperty("USER_AGENT", userAgentCustom);
                } catch (eUa) {
                    console.log("USER_AGENT no aplicado:", eUa);
                }
            }

            var listener = {
                onbufferingstart: function () {
                    console.log("Cargando buffer...");
                },
                onbufferingcomplete: function () {
                    console.log("Buffer listo.");
                    logEstadoAVPlay("BUFFER");
                    if (esFallbackLocal) {
                        activarPistaAudioAVPlay();
                    }
                    setTimeout(function () {
                        if (canalActual && canalActual.programa && canalActual.programa !== canalActual.nombre) {
                            actualizarProgramaEnVivo(canalActual.programa);
                        } else {
                            actualizarProgramaEnVivo(nombreCanal + " (En vivo)");
                        }
                    }, 3000);
                },
                onerror: function (error) {
                    var errTexto = JSON.stringify(error);
                    console.error("Error en AVPlay:", errTexto);
                    logEstadoAVPlay("ERR_STATE");

                    if (activarPistaAudioAVPlay()) {
                        return;
                    }

                    if (!esFallbackLocal && errTexto.indexOf("PLAYER_ERROR_CONNECTION_FAILED") !== -1) {
                        reintentarDailymotionLocal(urlFinal, false, idxActivo);
                    }
                }
            };

            webapis.avplay.setListener(listener);

            webapis.avplay.prepareAsync(
                function () {
                    logEstadoAVPlay("PREP_OK");
                    webapis.avplay.play();
                },
                function (err) {
                    var errTexto = JSON.stringify(err);
                    console.error("Error en prepareAsync:", errTexto);
                    logEstadoAVPlay("PREP_ERR");
                    if (!esFallbackLocal && errTexto.indexOf("PLAYER_ERROR_CONNECTION_FAILED") !== -1) {
                        reintentarDailymotionLocal(urlFinal, false, idxActivo);
                    }
                }
            );
        } catch (e2) {
            console.error("Excepción en AVPlay:", e2);
        }
    } else {
        var videoElement = document.getElementById("htmlvideo");
        if (videoElement) {
            videoElement.src = urlFinal;
            videoElement.play().catch(function (err) {
                if (err && err.name === "AbortError") return;
                console.log("Interacción requerida:", err);
            });
        }
    }
}


// ======================================================
// OBTENER STREAM DAILYMOTION
// ======================================================

function obtenerStreamDailymotion(videoId) {
    if (!videoId) return;

    var idxSolicitado = indiceReproduciendo;
    ultimoVideoIdDailymotion = videoId;

    var metadataUrl = "https://www.dailymotion.com/player/metadata/video/" + videoId + "?t=" + new Date().getTime();

    fetch(metadataUrl, { cache: "no-store" })
        .then(function (res) { return res.json(); })
        .then(function (data) {
            if (idxSolicitado !== indiceReproduciendo) return;

            var masterM3u8Url = null;

            if (data && data.qualities && data.qualities.auto && data.qualities.auto.length > 0) {
                masterM3u8Url = data.qualities.auto[0].url;
            }

            if (!masterM3u8Url) {
                console.error("No se encontró masterM3u8Url para:", videoId);
                return;
            }

            if (masterM3u8Url.indexOf("#") !== -1) {
                masterM3u8Url = masterM3u8Url.split("#")[0];
            }

            ultimoMasterDailymotion = masterM3u8Url;
            console.log("Master URL para AVPlay:", masterM3u8Url);
            lanzarAVPlay(masterM3u8Url, "", { esFallbackLocal: false, idxOrigen: idxSolicitado });
        })
        .catch(function (err) {
            console.error("Error Dailymotion:", err);
        });
}


// ======================================================
// ACTUALIZAR PROGRAMA EN VIVO
// ======================================================

function actualizarProgramaEnVivo(nuevoPrograma) {
    if (!nuevoPrograma) return;

    if (listaCanales[indiceReproduciendo]) {
        listaCanales[indiceReproduciendo].programa = nuevoPrograma;
    }

    var programEl = document.getElementById("osd-program");
    if (programEl) {
        programEl.innerText = "" + nuevoPrograma;
    }

    console.log("Metadatos en vivo detectados:", nuevoPrograma);
}


// ======================================================
// CONSULTAR PROGRAMA ACTUAL AL SERVIDOR EPG
// ======================================================

function obtenerProgramaActualParaCanal(urlCanal) {
    var requestId = ++currentEpgRequestId;
    var canalTarget = indiceReproduciendo;
    var urlServidorEPG = "https://proxy-dailymotion-tv.onrender.com/api/epg?url=" + encodeURIComponent(urlCanal);

    if (listaCanales[canalTarget]) {
        var canal = listaCanales[canalTarget];
        mostrarOSD(canalTarget + 1, canal.nombre, "Cargando programa...", "", "");
    }

    fetch(urlServidorEPG)
        .then(function (response) { return response.json(); })
        .then(function (data) {
            if (requestId !== currentEpgRequestId) return;

            var nombrePrograma = (data && data.programa) ? data.programa : "Transmisión en vivo";
            var horaInicio = (data && data.inicio) ? data.inicio : "";
            var horaFin = (data && data.fin) ? data.fin : "";
            var sigPrograma = (data && data.siguientePrograma) ? data.siguientePrograma : "";
            var sigInicio = (data && data.siguienteInicio) ? data.siguienteInicio : "";

            var horarioActualTexto = (horaInicio && horaFin) ? (horaInicio + " - " + horaFin) : "";
            var siguienteTexto = sigPrograma ? (sigPrograma + (sigInicio ? " (" + sigInicio + ")" : "")) : "";

            if (listaCanales[canalTarget]) {
                listaCanales[canalTarget].programa = nombrePrograma;
                listaCanales[canalTarget].horario = horarioActualTexto;
                listaCanales[canalTarget].siguiente = siguienteTexto;

                var canal = listaCanales[canalTarget];
                if (canalTarget === indiceReproduciendo) {
                    mostrarOSD(canalTarget + 1, canal.nombre, nombrePrograma, horarioActualTexto, canal.siguiente);
                }
            }
        })
        .catch(function (err) {
            if (requestId !== currentEpgRequestId) return;
            console.log("Error al consultar EPG:", err);
            if (listaCanales[canalTarget] && canalTarget === indiceReproduciendo) {
                var canal = listaCanales[canalTarget];
                mostrarOSD(canalTarget + 1, canal.nombre, "Transmisión en vivo", "", "");
            }
        });
}

async function cargarEPG(urlCanal) {
    try {
        const response = await fetch("https://proxy-dailymotion-tv.onrender.com/api/epg?url=" + encodeURIComponent(urlCanal));
        const data = await response.json();
        var el = document.getElementById("info-programa");
        if (el) {
            el.innerText = data.programa;
        }
    } catch (error) {
        console.error("Error al cargar EPG:", error);
    }
}


// ======================================================
// CONSOLA EN PANTALLA PARA PRUEBAS EN TIZEN (SIN PC)
// ======================================================

var debugConsoleVisible = true;
var debugLogBuffer = [];
var MAX_DEBUG_LOGS = 45;

function crearConsolaEnPantalla() {
    if (document.getElementById("tv-debug-console")) {
        return;
    }

    var box = document.createElement("div");
    box.id = "tv-debug-console";
    box.style.cssText = [
        "position:fixed",
        "left:24px",
        "bottom:24px",
        "width:920px",
        "max-width:calc(100vw - 48px)",
        "max-height:320px",
        "overflow:hidden",
        "background:rgba(10,12,16,0.88)",
        "color:#e5e7eb",
        "border:1px solid rgba(255,255,255,0.22)",
        "border-radius:8px",
        "padding:10px 14px",
        "font-family:Consolas,monospace",
        "font-size:15px",
        "line-height:1.35",
        "z-index:99999",
        "pointer-events:none",
        "white-space:pre-wrap",
        "word-break:break-all"
    ].join(";");

    document.body.appendChild(box);
    renderizarConsolaEnPantalla();
}

function formatearArgumentoDebug(arg) {
    if (arg === null) return "null";
    if (arg === undefined) return "undefined";
    if (typeof arg === "string") return arg;
    try {
        return JSON.stringify(arg);
    } catch (e) {
        return String(arg);
    }
}

function pushDebugLog(nivel, args) {
    var ahora = new Date();
    var hora = ahora.toTimeString().split(" ")[0];
    var texto = Array.prototype.slice.call(args).map(formatearArgumentoDebug).join(" ");

    texto = texto.replace(/(sec=)[^&]+/g, "$1***").replace(/(dmV1st=)[^&]+/g, "$1***");

    if (!Array.isArray(debugLogBuffer)) {
        debugLogBuffer = [];
    }

    debugLogBuffer.push("[" + hora + "] [" + nivel + "] " + texto);
    if (debugLogBuffer.length > MAX_DEBUG_LOGS) {
        debugLogBuffer.shift();
    }
    renderizarConsolaEnPantalla();
}

function renderizarConsolaEnPantalla() {
    var box = document.getElementById("tv-debug-console");
    if (!box) return;
    box.style.display = debugConsoleVisible ? "block" : "none";
    var logs = Array.isArray(debugLogBuffer) ? debugLogBuffer : [];
    box.textContent = logs.slice(-14).join("\n");
}

function toggleConsolaEnPantalla() {
    debugConsoleVisible = !debugConsoleVisible;
    renderizarConsolaEnPantalla();
}

(function instalarHookConsolaTV() {
    var origLog = console.log.bind(console);
    var origWarn = console.warn.bind(console);
    var origError = console.error.bind(console);

    console.log = function () {
        origLog.apply(console, arguments);
        pushDebugLog("LOG", arguments);
    };

    console.warn = function () {
        origWarn.apply(console, arguments);
        pushDebugLog("WARN", arguments);
    };

    console.error = function () {
        origError.apply(console, arguments);
        pushDebugLog("ERR", arguments);
    };

    window.addEventListener("error", function (ev) {
        pushDebugLog("WIN_ERR", [ev.message, (ev.filename || "") + ":" + (ev.lineno || 0)]);
    });

    window.addEventListener("unhandledrejection", function (ev) {
        pushDebugLog("PROMISE", [ev.reason]);
    });
})();

function logEstadoAVPlay(etiqueta) {
    if (typeof webapis === "undefined" || !webapis.avplay) {
        console.log(etiqueta || "AVPlay", "no disponible (modo PC)");
        return;
    }
    try {
        var estado = webapis.avplay.getState();
        var tracks = webapis.avplay.getTotalTrackInfo() || [];
        var resumenTracks = tracks.map(function (t) {
            return t.type + "#" + t.index + ":" + (t.extra_info || "");
        });
        console.log(etiqueta || "AVPlay", "state=" + estado, "tracks=" + resumenTracks.join(" | "));
    } catch (e) {
        console.error("getTotalTrackInfo error:", JSON.stringify(e));
    }
}

var fallbackDailymotionUsados = {};

function extraerVariantesLocalDesdeM3U8(textoM3U8, baseUrl) {
    if (!textoM3U8) return { videoUrl: null, audioUrl: null };
    var lineas = textoM3U8.split(/\r?\n/);
    var mejorVariante = null;
    var audioUri = null;

    for (var i = 0; i < lineas.length; i++) {
        var linea = lineas[i].trim();
        if (linea.indexOf("#EXT-X-MEDIA:") === 0 && linea.indexOf("TYPE=AUDIO") !== -1) {
            var matchUri = linea.match(/URI="([^"]+)"/);
            if (matchUri && matchUri[1] && !audioUri) {
                audioUri = matchUri[1];
            }
        } else if (linea.indexOf("#EXT-X-STREAM-INF:") === 0) {
            var siguiente = (lineas[i + 1] || "").trim();
            if (siguiente && siguiente.indexOf("#") !== 0) {
                if (!mejorVariante || linea.indexOf("720") !== -1 || linea.indexOf("480") !== -1) {
                    mejorVariante = siguiente;
                }
            }
        }
    }

    function resolver(u) {
        if (!u) return null;
        try { return new URL(u, baseUrl).href; } catch (e) { return u; }
    }

    return {
        videoUrl: resolver(mejorVariante),
        audioUrl: resolver(audioUri)
    };
}

function reintentarDailymotionLocal(urlFallida, reintentoHecho, idxEsperado) {
    if (reintentoHecho) return;
    if (typeof idxEsperado === "number" && idxEsperado !== indiceReproduciendo) return;
    if (!urlFallida || urlFallida.indexOf("cdndirector.dailymotion.com") === -1) return;

    var clave = String(idxEsperado) + "|" + urlFallida.split("?")[0];
    if (fallbackDailymotionUsados[clave]) return;
    fallbackDailymotionUsados[clave] = true;

    console.warn("Fallback local DM: leyendo manifiesto desde la app...");

    fetch(urlFallida, { cache: "no-store" })
        .then(function (res) {
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.text();
        })
        .then(function (m3u8Text) {
            if (typeof idxEsperado === "number" && idxEsperado !== indiceReproduciendo) return;
            var variantes = extraerVariantesLocalDesdeM3U8(m3u8Text, urlFallida);
            console.log("Fallback DM audioUrl:", variantes.audioUrl || "ninguna");
            if (!variantes.videoUrl) {
                console.error("Fallback local DM: sin variante de video");
                return;
            }
            lanzarAVPlay(variantes.videoUrl, "", {
                esFallbackLocal: true,
                idxOrigen: idxEsperado,
                audioUrlRespaldo: variantes.audioUrl
            });
        })
        .catch(function (err) {
            console.error("Fallback local DM falló:", err);
        });
}