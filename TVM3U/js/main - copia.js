var listaCanales = [];
var indiceSeleccionado = 0;
var indiceReproduciendo = 0; // NUEVO: Rastrea el canal que suena actualmente
var currentEpgRequestId = 0; // NUEVO: Control para evitar conflictos de respuestas lentas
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

// ======================================================
// INICIO
// ======================================================

window.onload = function () {
    inicializarReproductorHTML();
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
    if (!wrapper || !videoId) return;

    detenerAVPlay();
    reproduciendoDailymotion = true;

    var urlDailymotion =
        "https://www.dailymotion.com/embed/video/" +
        videoId +
        "?autoplay=1&endscreen-enable=0&controls=1";

    wrapper.innerHTML = "";

    var iframe = document.createElement("iframe");
    iframe.id = "dailymotion-player";
    iframe.src = urlDailymotion;
    iframe.style.cssText =
        "position:absolute;top:0;left:0;width:100%;height:100%;border:0;margin:0;padding:0;background:#000;";
    iframe.setAttribute("allow", "autoplay; fullscreen; picture-in-picture");
    iframe.setAttribute("allowfullscreen", "true");
    iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");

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

    // Crear AVPlay nuevamente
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

                // Si la lista está visible al cargar, mostrar el OSD de inmediato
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

    var urlFinal =
        URL_GITHUB_M3U +
        "?t=" +
        timestamp;

    if (window.fetch) {

        fetch(urlFinal, {
            cache: "reload"
        })

            .then(function (response) {

                if (!response.ok) {
                    throw new Error(
                        "HTTP Status " +
                        response.status
                    );
                }

                return response.text();
            })

            .then(function (data) {

                procesarYActualizarLista(
                    data,
                    "GitHub Directo (Fetch)"
                );
            })

            .catch(function (err) {

                console.warn(
                    "Falló Fetch directo. " +
                    "Intentando vía Proxy CORS:",
                    err
                );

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

    var urlProxy =
        URL_PROXY_M3U +
        "&t=" +
        timestamp;

    if (window.fetch) {

        fetch(urlProxy, {
            cache: "no-store"
        })

            .then(function (res) {
                return res.text();
            })

            .then(function (data) {

                procesarYActualizarLista(
                    data,
                    "GitHub vía Proxy"
                );
            })

            .catch(function (e) {

                console.error(
                    "Error definitivo al descargar desde GitHub:",
                    e
                );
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

    xhr.setRequestHeader(
        "Cache-Control",
        "no-cache, no-store, must-revalidate"
    );

    xhr.setRequestHeader(
        "Pragma",
        "no-cache"
    );

    xhr.setRequestHeader(
        "Expires",
        "0"
    );

    xhr.onreadystatechange = function () {

        if (xhr.readyState === 4) {

            if (
                xhr.status === 200 &&
                xhr.responseText
            ) {

                procesarYActualizarLista(
                    xhr.responseText,
                    "GitHub (XHR)"
                );

            } else {

                console.warn(
                    "Error XHR TV Status:",
                    xhr.status
                );
            }
        }
    };

    xhr.send();
}


// ======================================================
// PROCESAR LISTA
// ======================================================

function procesarYActualizarLista(
    contenidoM3U,
    fuente
) {

    var canalesNuevos =
        parsearM3U(contenidoM3U);

    if (
        canalesNuevos &&
        canalesNuevos.length > 0
    ) {

        listaCanales = canalesNuevos;

        if (
            indiceSeleccionado >=
            listaCanales.length
        ) {

            indiceSeleccionado = 0;
        }

        renderizarCanales(
            listaCanales
        );

        actualizarSeleccionVisual();

        console.log(
            "¡Lista actualizada con éxito " +
            "en la TV desde: " +
            fuente +
            "!"
        );

    } else {

        console.warn(
            "La lista descargada desde " +
            fuente +
            " estaba vacía o con formato inválido."
        );
    }
}


// ======================================================
// PARSEAR M3U
// ======================================================

// ======================================================
// PARSEAR M3U (Mejorado para separar Canal y Programa)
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
            var matchTvgName =
                linea.match(/tvg-name="([^"]+)"/i);

            tvgName = matchTvgName
                ? matchTvgName[1]
                : "";

            var partes = linea.split(",");
            var tituloCompleto =
                partes.slice(1).join(",").trim();

            if (tituloCompleto.indexOf(" - ") !== -1) {
                var subPartes = tituloCompleto.split(" - ");

                nombreCanal = subPartes[0].trim();

                programaActual =
                    subPartes.slice(1).join(" - ").trim();
            } else {
                nombreCanal = tvgName || tituloCompleto;
                programaActual = tituloCompleto;
            }

        } else if (
            linea.startsWith("#EXTVLCOPT:http-user-agent=")
        ) {
            userAgentTemporal =
                linea.substring(
                    "#EXTVLCOPT:http-user-agent=".length
                ).trim();

        } else if (
            linea.startsWith("#EXTVLCOPT:http-referrer=")
        ) {
            refererTemporal =
                linea.substring(
                    "#EXTVLCOPT:http-referrer=".length
                ).trim();

        } else if (
            linea.startsWith("#EXTVLCOPT:network-caching=")
        ) {
            networkCachingTemporal =
                linea.substring(
                    "#EXTVLCOPT:network-caching=".length
                ).trim();

        } else if (!linea.startsWith("#")) {

            canales.push({
                nombre: nombreCanal ||
                    ("Canal " + (canales.length + 1)),

                programa: programaActual ||
                    "Transmisión en vivo",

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
// RENDERIZAR CANALES (Muestra el número y el nombre del canal)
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

        // Formateamos el número a dos dígitos (ej. 01, 02...)
        var numCanal = index + 1;
        var numFormateado = (numCanal < 10 ? "0" : "") + numCanal;

        // Asignamos el número seguido del nombre del canal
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

    var keyCode =
        e.keyCode;

    console.log(
        "Tecla presionada KeyCode:",
        keyCode
    );


    // Canal siguiente
    if (
        keyCode === 427 ||
        keyCode === 33
    ) {

        cambiarCanalRelativo(1);

        e.preventDefault();

        return;
    }


    // Canal anterior
    else if (
        keyCode === 428 ||
        keyCode === 34
    ) {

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

                /*
                // Actualizar OSD en tiempo real al subir
                if (listaCanales.length > 0 && listaCanales[indiceSeleccionado]) {
                    var c = listaCanales[indiceSeleccionado];
                    mostrarOSD(indiceSeleccionado + 1, c.nombre, c.programa);
                }
                    */
            }
        }

        else if (keyCode === 40) {
            if (indiceSeleccionado < listaCanales.length - 1) {
                indiceSeleccionado++;
                actualizarSeleccionVisual();
                /*
                // Actualizar OSD en tiempo real al bajar
                if (listaCanales.length > 0 && listaCanales[indiceSeleccionado]) {
                    var c = listaCanales[indiceSeleccionado];
                    mostrarOSD(indiceSeleccionado + 1, c.nombre, c.programa);
                }
                    */
            }
        }

        else if (keyCode === 13) {
            if (listaCanales[indiceSeleccionado]) {
                reproducirCanal(listaCanales[indiceSeleccionado].url);
                ocultarLista();
            }
        }

        else if (keyCode === 27) {
            ocultarLista();
        }
    }

    // LISTA OCULTA
    else {

        if (
            keyCode === 38 ||
            keyCode === 40 ||
            keyCode === 13 ||
            keyCode === 27
        ) {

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

        // Al abrir la lista, mostramos el canal en reproducción con su programa, horario y el siguiente guardados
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

        // Al ocultar la lista, el OSD desaparece tras 4 segundos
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

    var elementos =
        document.querySelectorAll(
            "#playlist li"
        );

    elementos.forEach(
        function (el, idx) {

            if (
                idx ===
                indiceSeleccionado
            ) {

                el.classList.add(
                    "selected"
                );

                el.scrollIntoView({
                    block: "nearest"
                });

            } else {

                el.classList.remove(
                    "selected"
                );
            }
        }
    );
}


// ======================================================
// REPRODUCIR CANAL (Actualizado con soporte para User-Agent)
// ======================================================

function reproducirCanal(streamUrl) {
    console.log("Reproduciendo:", streamUrl);

    // El canal que el usuario seleccionó pasa a ser el canal activo en reproducción
    indiceReproduciendo = indiceSeleccionado;

    var canalActual = listaCanales[indiceReproduciendo];
    var userAgentCustom = ""; // Variable para la cabecera opcional

    if (canalActual) {
        // LIMPIEZA PREVENTIVA: Borramos los datos viejos para que canales sin EPG no hereden info anterior
        canalActual.programa = "Transmisión en vivo";
        canalActual.horario = "";

        // Capturamos el User-Agent específico si el canal lo tiene definido en el M3U
        userAgentCustom = canalActual.userAgent || "";

        // Mostramos el OSD limpio de inmediato con el nombre del canal
        mostrarOSD(indiceReproduciendo + 1, canalActual.nombre, "Cargando programa...", "");

        // Consultamos al servidor EPG
        obtenerProgramaActualParaCanal(streamUrl);
    }

    // 1. Si es de Dailymotion...
    if (esDailymotion(streamUrl)) {
        var videoId = obtenerIdDailymotion(streamUrl);
        if (videoId) {
            obtenerStreamDailymotion(videoId);
            return;
        }
    }

    // 2. Si es M3U8 directo... pasamos la URL y el User-Agent capturado
    lanzarAVPlay(streamUrl, userAgentCustom);
}
// ======================================================
// OSD (Actualizado para mostrar Programa Actual y Siguiente)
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

        // Añadir el siguiente programa justo abajo en un color más tenue
        if (siguienteTexto) {
            contenidoHtml += '<br><span style="font-size: 14px; color: #aaa; margin-top: 4px; display: inline-block;">Próximo: ' + siguienteTexto + '</span>';
        }

        programEl.innerHTML = contenidoHtml;
    }

    // Mostramos el banner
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

function cambiarCanalRelativo(
    direccion
) {

    if (
        listaCanales.length === 0
    ) {

        return;
    }


    var nuevoIndice =
        indiceSeleccionado +
        direccion;


    if (nuevoIndice < 0) {

        nuevoIndice =
            listaCanales.length - 1;

    }

    else if (
        nuevoIndice >=
        listaCanales.length
    ) {

        nuevoIndice = 0;
    }


    indiceSeleccionado =
        nuevoIndice;


    actualizarSeleccionVisual();


    reproducirCanal(
        listaCanales[
            indiceSeleccionado
        ].url
    );
}


// ======================================================
// SALIDA TRIPLE
// ======================================================

function manejadorSalidaTriplePulsacion() {

    contadorSalir++;


    clearTimeout(
        temporizadorSalir
    );


    temporizadorSalir =
        setTimeout(
            function () {

                contadorSalir = 0;

            },
            1500
        );


    if (contadorSalir === 1) {

        console.log(
            "Presiona 2 veces más para salir."
        );

    }

    else if (
        contadorSalir === 2
    ) {

        console.log(
            "Presiona 1 vez más para salir."
        );

    }

    else if (
        contadorSalir >= 3
    ) {

        console.log(
            "Cerrando la aplicación..."
        );


        if (
            window.tizen &&
            window.tizen.application
        ) {

            tizen.application
                .getCurrentApplication()
                .exit();
        }
    }
}
// ======================================================
// LANZAR AVPLAY (Usando Proxy en la nube para canales protegidos)
// ======================================================

function lanzarAVPlay(urlFinal, userAgentCustom) {
    prepararAVPlay();

    var canalActual = listaCanales[indiceSeleccionado];
    var nombreCanal = canalActual ? canalActual.nombre : "Canal";

    mostrarOSD(indiceSeleccionado + 1, nombreCanal, "Cargando programa...");

    // Si el enlace pertenece a BunnyCDN o requiere cabeceras especiales que Tizen bloquea,
    // lo ruteamos a través de nuestro proxy en Render para que inyecte los headers por backend.
    var urlParaReproducir = urlFinal;
    /* if (urlFinal.indexOf("cdn.vivamediosni.com") !== -1) {
         urlParaReproducir = "https://vivamediosni-proxy.onrender.com/api/stream?url=" + encodeURIComponent(urlFinal);
     }*/

    if (typeof webapis !== "undefined" && webapis.avplay) {
        try {
            webapis.avplay.stop();
            webapis.avplay.close();
        } catch (e1) {
            console.log("Limpieza de AVPlay:", e1);
        }

        try {
            webapis.avplay.open(urlParaReproducir);
            webapis.avplay.setDisplayRect(0, 0, window.innerWidth || 1920, window.innerHeight || 1080);

            var listener = {
                onbufferingstart: function () {
                    console.log("Cargando buffer...");
                },
                onbufferingcomplete: function () {
                    console.log("Buffer listo.");
                    setTimeout(function () {
                        if (canalActual && canalActual.programa && canalActual.programa !== canalActual.nombre) {
                            actualizarProgramaEnVivo(canalActual.programa);
                        } else {
                            actualizarProgramaEnVivo(nombreCanal + " (En vivo)");
                        }
                    }, 3000);
                },
                onerror: function (error) {
                    console.error("Error en AVPlay:", error);
                }
            };

            webapis.avplay.setListener(listener);

            webapis.avplay.prepareAsync(
                function () {
                    webapis.avplay.play();
                },
                function (err) {
                    console.error("Error en prepareAsync:", err);
                }
            );
        } catch (e2) {
            console.error("Excepción en AVPlay:", e2);
        }
    } else {
        // Modo navegador web PC (HTML5 video)
        var videoElement = document.getElementById("htmlvideo");
        if (videoElement) {
            var canalAlIniciar = indiceReproduciendo;
            var canalObj = listaCanales[canalAlIniciar];
            var vidId = (canalObj && typeof obtenerIdDailymotion === "function")
                ? obtenerIdDailymotion(canalObj.url)
                : null;

            videoElement.muted = false;
            videoElement.volume = 1.0;
            videoElement.src = urlParaReproducir;

            videoElement.play().catch(function (err) {
                console.log("Interacción requerida:", err);
            });

            if (vidId && typeof reproducirDailymotion === "function") {
                setTimeout(function () {
                    var vActual = document.getElementById("htmlvideo");
                    if (
                        vActual &&
                        canalAlIniciar === indiceReproduciendo &&
                        (vActual.webkitAudioDecodedByteCount || 0) === 0
                    ) {
                        console.warn("Sin audio decodificado en htmlvideo; cambiando a iframe de Dailymotion.");
                        reproducirDailymotion(vidId);
                    }
                }, 4000);
            }
        }
    }
}
// ======================================================
// OBTENER STREAM DAILYMOTION COMPATIBLE CON 720P / TIZEN
// ======================================================

function obtenerStreamDailymotion(videoId) {
    if (!videoId) {
        console.error("ID de Dailymotion no válido.");
        return;
    }

    console.log("Procesando señal Dailymotion:", videoId);

    var metadataUrl = "https://www.dailymotion.com/player/metadata/video/" + videoId + "?t=" + new Date().getTime();

    fetch(metadataUrl, { cache: "no-store" })
        .then(function (response) {
            return response.json();
        })
        .then(function (data) {
            var masterM3u8Url = null;

            // Extraer la URL principal de la respuesta de metadatos
            if (data && data.qualities && data.qualities.auto && data.qualities.auto.length > 0) {
                masterM3u8Url = data.qualities.auto[0].url;
            } else if (data && data.qualities) {
                var keys = Object.keys(data.qualities);
                for (var k = 0; k < keys.length; k++) {
                    var q = data.qualities[keys[k]];
                    if (Array.isArray(q) && q.length > 0 && q[0].url) {
                        masterM3u8Url = q[0].url;
                        break;
                    }
                }
            }

            if (!masterM3u8Url) {
                console.error("No se encontraron enlaces de video para el ID:", videoId);
                return;
            }

            // Descargar el manifiesto máster desde la TV para parsear la variante HLS adecuada
            return fetch(masterM3u8Url, { cache: "no-store" })
                .then(function (m3uRes) {
                    return m3uRes.text();
                })
                .then(function (m3uText) {
                    var lines = m3uText.split("\n");
                    var finalUrl = "";

                    // Buscar primero sub-variantes que contengan sec2(...) o URLs absolutas de CDN
                    for (var i = 0; i < lines.length; i++) {
                        var line = lines[i].trim();

                        // Omitir líneas vacías y comentarios de M3U8
                        if (line.length === 0 || line.indexOf("#") === 0) {
                            continue;
                        }

                        if (line.indexOf("http") === 0 || line.indexOf("sec2(") !== -1) {
                            finalUrl = line;
                            // Preferir la variante con el token de seguridad activo
                            if (line.indexOf("sec2(") !== -1) {
                                break;
                            }
                        }
                    }

                    // Si no se encuentra variante interna, se utiliza la URL máster directa
                    if (!finalUrl) {
                        finalUrl = masterM3u8Url;
                    }

                    // Limpieza crítica para Tizen AVPlay: eliminar querystrings o fragmentos #cell=
                    if (finalUrl.indexOf("#") !== -1) {
                        finalUrl = finalUrl.split("#")[0];
                    }

                    console.log("URL resuelta para canal " + videoId + ":", finalUrl);
                    lanzarAVPlay(finalUrl);
                });
        })
        .catch(function (err) {
            console.error("Error al procesar el canal de Dailymotion:", err);
        });
}

function seleccionarVarianteDailymotion(m3uText, masterUrl) {
    var lines = m3uText.split(/\r?\n/);
    var audioGroupsConUri = {};
    var variantes = [];

    // 1. Detectar grupos de audio externos (#EXT-X-MEDIA:TYPE=AUDIO,...,URI="...")
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf("#EXT-X-MEDIA:") === 0 && line.indexOf("TYPE=AUDIO") !== -1) {
            var groupMatch = line.match(/GROUP-ID="([^"]+)"/);
            var uriMatch = line.match(/URI="([^"]+)"/);
            if (groupMatch && uriMatch) {
                audioGroupsConUri[groupMatch[1]] = true;
            }
        }
    }

    // 2. Parsear variantes #EXT-X-STREAM-INF
    for (var j = 0; j < lines.length; j++) {
        var current = lines[j].trim();
        if (current.indexOf("#EXT-X-STREAM-INF:") !== 0) {
            continue;
        }

        var uriVariante = "";
        for (var k = j + 1; k < lines.length; k++) {
            var candidate = lines[k].trim();
            if (candidate && candidate.indexOf("#") !== 0) {
                uriVariante = candidate;
                j = k;
                break;
            }
        }
        if (!uriVariante) {
            continue;
        }

        var bwMatch = current.match(/BANDWIDTH=(\d+)/);
        var resMatch = current.match(/RESOLUTION=\d+x(\d+)/);
        var audioMatch = current.match(/AUDIO="([^"]+)"/);
        var codecsMatch = current.match(/CODECS="([^"]+)"/);

        var bandwidth = bwMatch ? parseInt(bwMatch[1], 10) : 0;
        var height = resMatch ? parseInt(resMatch[1], 10) : 0;
        var audioGroup = audioMatch ? audioMatch[1] : null;
        var codecs = codecsMatch ? codecsMatch[1].toLowerCase() : "";

        var tieneAudioEmbebido = codecs.indexOf("mp4a") !== -1 || codecs.indexOf("aac") !== -1 || codecs.indexOf("opus") !== -1;
        var usaAudioExterno = Boolean(audioGroup && audioGroupsConUri[audioGroup]);

        variantes.push({
            url: resolverUrlDailymotion(uriVariante, masterUrl),
            bandwidth: bandwidth,
            height: height,
            tieneAudioEmbebido: tieneAudioEmbebido,
            usaAudioExterno: usaAudioExterno
        });
    }

    if (variantes.length === 0) {
        // Respaldo si el manifiesto no trae STREAM-INF (ej. sec2 directo)
        var fallbackUrl = "";
        for (var m = 0; m < lines.length; m++) {
            var l = lines[m].trim();
            if (!l || l.indexOf("#") === 0) continue;
            if (l.indexOf("http") === 0 || l.indexOf("sec2(") !== -1) {
                fallbackUrl = resolverUrlDailymotion(l, masterUrl);
                if (l.indexOf("sec2(") !== -1) break;
            }
        }
        return {
            url: fallbackUrl || limpiarFragmentoDailymotion(masterUrl),
            height: 0,
            tieneAudioEmbebido: false,
            audioSeparadoSinMux: false
        };
    }

    // Priorizar variantes entre 480p y 720p con audio embebido, y penalizar 240p / menores de 360p
    variantes.sort(function (a, b) {
        var scoreA =
            (a.tieneAudioEmbebido ? 100 : 0) +
            (a.height >= 480 && a.height <= 720 ? 60 : 0) +
            (a.height === 360 ? 20 : 0) -
            (a.height > 0 && a.height < 360 ? 80 : 0) -
            (a.usaAudioExterno && !a.tieneAudioEmbebido ? 60 : 0);

        var scoreB =
            (b.tieneAudioEmbebido ? 100 : 0) +
            (b.height >= 480 && b.height <= 720 ? 60 : 0) +
            (b.height === 360 ? 20 : 0) -
            (b.height > 0 && b.height < 360 ? 80 : 0) -
            (b.usaAudioExterno && !b.tieneAudioEmbebido ? 60 : 0);

        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.bandwidth - a.bandwidth;
    });;

    var mejor = variantes[0];
    var todasSinMux = variantes.every(function (v) {
        return v.usaAudioExterno && !v.tieneAudioEmbebido;
    });

    return {
        url: mejor.url,
        height: mejor.height,
        tieneAudioEmbebido: mejor.tieneAudioEmbebido,
        audioSeparadoSinMux: todasSinMux
    };
}

function limpiarFragmentoDailymotion(url) {
    if (!url) return "";
    // Conserva sec2(...) si existe; solo quita fragmentos #cell=... al final
    var idxHash = url.indexOf("#");
    if (idxHash !== -1 && url.indexOf("sec2(", idxHash) === -1) {
        return url.substring(0, idxHash);
    }
    return url;
}

function resolverUrlDailymotion(url, baseUrl) {
    var limpia = limpiarFragmentoDailymotion(url);
    if (!limpia) return limpiarFragmentoDailymotion(baseUrl);
    if (limpia.indexOf("http://") === 0 || limpia.indexOf("https://") === 0 || limpia.indexOf("sec2(") === 0) {
        return limpia;
    }
    try {
        return new URL(limpia, baseUrl).toString();
    } catch (e) {
        return limpia;
    }
}

function programarVerificacionAudioDailymotion(videoId, canalObjetivo) {
    if (typeof webapis === "undefined" || !webapis.avplay) {
        return;
    }

    setTimeout(function () {
        if (canalObjetivo !== indiceReproduciendo || !reproduciendoDailymotion && false) {
            // Nota: lanzarAVPlay pone reproduciendoDailymotion en false
        }
        if (canalObjetivo !== indiceReproduciendo) {
            return;
        }

        try {
            var tracks = webapis.avplay.getTotalTrackInfo();
            var audioTracks = [];
            for (var i = 0; i < tracks.length; i++) {
                if (tracks[i].type === "SOUND") {
                    audioTracks.push(tracks[i]);
                }
            }

            if (audioTracks.length > 0) {
                webapis.avplay.setSelectTrack("SOUND", audioTracks[0].index);
                console.log("Audio AVPlay confirmado en track:", audioTracks[0].index);
            } else if (typeof reproducirDailymotion === "function") {
                console.warn("AVPlay sin pista SOUND en Dailymotion; cambiando a iframe.");
                reproducirDailymotion(videoId);
            }
        } catch (e) {
            console.log("No se pudo verificar pistas SOUND en AVPlay:", e);
        }
    }, 3500);
}
// ======================================================
// ACTUALIZAR PROGRAMA EN VIVO (Corregido con índice activo)
// ======================================================

function actualizarProgramaEnVivo(nuevoPrograma) {
    if (!nuevoPrograma) return;

    // CORREGIDO: Usamos indiceReproduciendo en lugar de indiceSeleccionado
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
        .then(function (response) {
            return response.json();
        })
        .then(function (data) {
            if (requestId !== currentEpgRequestId) {
                return;
            }

            // Datos del programa actual
            var nombrePrograma = (data && data.programa) ? data.programa : "Transmisión en vivo";
            var horaInicio = (data && data.inicio) ? data.inicio : "";
            var horaFin = (data && data.fin) ? data.fin : "";

            // Datos del siguiente programa
            var sigPrograma = (data && data.siguientePrograma) ? data.siguientePrograma : "";
            var sigInicio = (data && data.siguienteInicio) ? data.siguienteInicio : "";

            // Horario estricto del programa ACTUAL
            var horarioActualTexto = "";
            if (horaInicio && horaFin) {
                horarioActualTexto = horaInicio + " - " + horaFin;
            }

            // Texto limpio para el próximo programa
            var siguienteTexto = "";
            if (sigPrograma) {
                siguienteTexto = sigPrograma + (sigInicio ? " (" + sigInicio + ")" : "");
            }

            if (listaCanales[canalTarget]) {
                // Guardamos los valores de forma limpia en el objeto del canal
                listaCanales[canalTarget].programa = nombrePrograma;
                listaCanales[canalTarget].horario = horarioActualTexto;
                listaCanales[canalTarget].siguiente = siguienteTexto;

                var canal = listaCanales[canalTarget];

                if (canalTarget === indiceReproduciendo) {
                    // Pasamos el programa actual, su horario real y el texto del siguiente programa por separado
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
        const response = await fetch(`https://proxy-dailymotion-tv.onrender.com/api/epg?url=${encodeURIComponent(urlCanal)}`);
        const data = await response.json();
        // Actualizar el texto del OSD / cartel de información en la TV
        document.getElementById('info-programa').innerText = data.programa;
    } catch (error) {
        console.error("Error al cargar EPG:", error);
    }
}