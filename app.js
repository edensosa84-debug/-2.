const FB = "https://chat-clase-f7b1a-default-rtdb" + ".firebaseio.com";
const CL = "b1x2v83x", PR = "chat_clase";
const PIN_DEFECTO = "2007";

let miId = localStorage.getItem("idDispositivoClase");
if (!miId) {
  miId = "u_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
  localStorage.setItem("idDispositivoClase", miId);
}

let nom = localStorage.getItem("nomClase") || "";
let avatar = localStorage.getItem("avClase") || "🧑‍🎓";
let modoNotas = false;
let citaActual = null;
const vistosMostrados = {};
let ultimosMensajes = new Array();

const modalPerfil = document.getElementById("modalPerfil");
const modalLock = document.getElementById("modalLock");
const st = document.getElementById("st");
const caja = document.getElementById("caja");
const inColor = document.getElementById("inColor");
const bNotas = document.getElementById("bNotas");

// 1. BLOQUEO BIOMÉTRICO (WebAuthn Huella/Rostro) Y PIN
document.getElementById("bLock").onclick = () => {
  sessionStorage.setItem("chatLocked", "1");
  modalLock.style.display = "flex";
};
if (sessionStorage.getItem("chatLocked") === "1") modalLock.style.display = "flex";

document.getElementById("btnPinUnlock").onclick = () => {
  if (document.getElementById("inPin").value === PIN_DEFECTO) {
    sessionStorage.removeItem("chatLocked");
    document.getElementById("inPin").value = "";
    modalLock.style.display = "none";
  } else {
    alert("PIN incorrecto.");
  }
};

document.getElementById("btnBioUnlock").onclick = async () => {
  if (!window.PublicKeyCredential) return alert("Tu navegador no soporta huella/rostro. Usa el PIN.");
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: "Chat de Clase" },
        user: { id: new Uint8Array(16), name: nom || "usuario", displayName: nom || "Usuario" },
        pubKeyCredParams: [{ alg: -7, type: "public-key" }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
        timeout: 30000
      }
    });
    sessionStorage.removeItem("chatLocked");
    modalLock.style.display = "none";
  } catch (e) {
    alert("No se pudo verificar biometría. Puedes entrar con el PIN.");
  }
};

// 2. PERFIL, AVATAR Y FONDO
document.querySelectorAll(".av").forEach((el) => {
  if (el.textContent === avatar) el.classList.add("sel");
  el.onclick = () => {
    document.querySelectorAll(".av").forEach((x) => x.classList.remove("sel"));
    el.classList.add("sel");
    avatar = el.textContent;
  };
});

const colorGuardado = localStorage.getItem("fondoChatClase");
if (colorGuardado) { caja.style.backgroundColor = colorGuardado; inColor.value = colorGuardado; }
document.getElementById("bColor").onclick = () => inColor.click();
inColor.oninput = () => { caja.style.backgroundColor = inColor.value; localStorage.setItem("fondoChatClase", inColor.value); };

function checkNom() {
  if (!nom) modalPerfil.style.display = "flex";
  else { modalPerfil.style.display = "none"; st.textContent = `● En línea: ${avatar} ${nom}`; }
}
document.getElementById("fReg").onsubmit = (e) => {
  e.preventDefault();
  nom = document.getElementById("inNom").value.trim();
  if (nom) {
    localStorage.setItem("nomClase", nom);
    localStorage.setItem("avClase", avatar);
    checkNom();
    marcarTodosVistos();
  }
};
document.getElementById("bNom").onclick = () => { document.getElementById("inNom").value = nom; modalPerfil.style.display = "flex"; };
checkNom();

// 3. CONEXIÓN FIREBASE Y MODO BLOC DE NOTAS
const cdn = "https://www.gstatic" + ".com/firebasejs/10.12.2/";
const { initializeApp } = await import(cdn + "firebase-app.js");
const { getDatabase, ref, push, remove, update, onValue } = await import(cdn + "firebase-database.js");
const db = getDatabase(initializeApp({ databaseURL: FB }));
let rutaActual = ref(db, "mensajes_clase");
let unsub = null;

function escucharRuta() {
  if (unsub) unsub();
  unsub = onValue(rutaActual, (snapshot) => {
    const data = snapshot.val();
    caja.innerHTML = "";
    if (!data) { ultimosMensajes = new Array(); return; }
    const ahora = Date.now();
    const entradas = Object.entries(data);
    ultimosMensajes = entradas;

    entradas.forEach((par) => {
      const id = par.at(0), val = par.at(1);
      // Eliminar automáticamente mensajes temporales expirados
      if (val.expira && ahora > val.expira) {
        remove(ref(db, `${modoNotas ? "notas_" + miId : "mensajes_clase"}/${id}`));
        return;
      }
      const esMio = val.uid ? (val.uid === miId) : (val.a === nom);
      if (!modoNotas && esMio && val.vistos) {
        const lectores = Object.values(val.vistos);
        const ultimoLector = lectores.at(-1);
        const previo = Reflect.get(vistosMostrados, id);
        if (ultimoLector && (!previo || previo.lector !== ultimoLector)) {
          Reflect.set(vistosMostrados, id, { lector: ultimoLector, hasta: Date.now() + 4000 });
          setTimeout(() => {
            const span = document.getElementById("chk-" + id);
            if (span) { span.textContent = "✓✓"; span.style.color = "#0284c7"; span.style.fontWeight = "800"; }
          }, 4050);
        }
      }
      pintar(id, val);
    });
    if (!modoNotas) marcarTodosVistos();
  });
}
escucharRuta();

bNotas.onclick = () => {
  modoNotas = !modoNotas;
  bNotas.classList.toggle("activo", modoNotas);
  document.getElementById("tituloSala").textContent = modoNotas ? "📝 Bloc de Notas Privado" : "Chat de Clase";
  rutaActual = ref(db, modoNotas ? "notas_" + miId : "mensajes_clase");
  escucharRuta();
};
function marcarTodosVistos() {
  if (!nom || document.hidden || modoNotas) return;
  ultimosMensajes.forEach((par) => {
    const id = par.at(0), d = par.at(1);
    const esMio = d.uid ? (d.uid === miId) : (d.a === nom);
    if (!esMio && (!d.vistos || !Reflect.get(d.vistos, miId))) {
      update(ref(db, `mensajes_clase/${id}/vistos`), { [miId]: nom });
    }
  });
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) marcarTodosVistos(); });

const hr = () => { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };

function env(o) {
  const tiempoTemp = Number(document.getElementById("selTemp").value);
  const payload = { ...o, av: avatar, uid: miId, ts: Date.now() };
  if (tiempoTemp > 0) payload.expira = Date.now() + tiempoTemp;
  if (citaActual) { payload.cita = citaActual; cancelarCita(); }
  push(rutaActual, payload).catch(() => alert("Error al guardar en Firebase."));
}

// 4. CITAS, FORMATO DE TEXTO Y ENVÍO
function cancelarCita() {
  citaActual = null;
  document.getElementById("barraCita").style.display = "none";
}
document.getElementById("btnCancelarCita").onclick = cancelarCita;

document.getElementById("fChat").onsubmit = (e) => {
  e.preventDefault();
  if (!nom) return checkNom();
  const txt = document.getElementById("inTxt").value.trim();
  if (!txt) return;
  env({ a: nom, t: "txt", c: txt, h: hr() });
  document.getElementById("inTxt").value = "";
};

function formatearTexto(texto) {
  const p = document.createElement("p");
  p.textContent = texto;
  let html = p.innerHTML;
  // Negritas *texto* y cursivas _texto_
  html = html.replace(/\*([^*]+)\*/g, "<strong>$1</strong>");
  html = html.replace(/_([^_]+)_/g, "<em>$1</em>");
  // Listas que empiezan con "- "
  html = html.replace(/(?:^|\n)-\s+(.+)/g, "<br>• $1");
  // Enlaces clicables
  html = html.replace(/((?:https?:\/\/|www\.)[^\s<]+)/gi, (url) => {
    const href = url.startsWith("http") ? url : "https://" + url;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;text-decoration:underline;word-break:break-all;">${url}</a>`;
  });
  return html;
}

// 5. ARCHIVOS, NOTAS DE VOZ Y VIDEOMENSAJE DE 60s
async function subir(f) {
  const fd = new FormData();
  fd.append("file", f);
  fd.append("upload_preset", PR);
  const host = "api.cloudinary" + ".com";
  const r = await fetch(`https://${host}/v1_1/${CL}/auto/upload`, { method: "POST", body: fd });
  return (await r.json()).secure_url || null;
}

const inFile = document.getElementById("inFile");
document.getElementById("bFile").onclick = () => inFile.click();
inFile.onchange = async () => {
  if (!nom) return checkNom();
  const f = inFile.files.item(0);
  if (!f) return;
  if (f.size > 100 * 1024 * 1024) return alert("El archivo supera el límite gratuito de 100 MB.");
  st.textContent = "⏳ Subiendo archivo...";
  const url = await subir(f);
  if (url) {
    let tipo = "doc";
    if (f.type.startsWith("image/")) tipo = "img";
    else if (f.type.startsWith("video/")) tipo = "vid";
    else if (f.type.startsWith("audio/")) tipo = "aud";
    env({ a: nom, t: tipo, c: url, nombreDoc: f.name, h: hr() });
  }
  st.textContent = `● En línea: ${avatar} ${nom}`;
  inFile.value = "";
};

// Nota de voz (máx 60s)
let rec, ch = new Array(), grab = false, timerVoz = null;
const bVoz = document.getElementById("bVoz");
bVoz.onclick = async () => {
  if (!nom) return checkNom();
  if (!grab) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "audio/webm";
      rec = new MediaRecorder(stream, { mimeType: mime });
      ch = new Array();
      rec.ondataavailable = (e) => ch.push(e.data);
      rec.onstop = async () => {
        clearTimeout(timerVoz);
        st.textContent = "⏳ Enviando audio...";
        const url = await subir(new Blob(ch, { type: mime }));
        if (url) env({ a: nom, t: "aud", c: url, h: hr() });
        st.textContent = `● En línea: ${avatar} ${nom}`;
        stream.getTracks().forEach((x) => x.stop());
      };
      rec.start();
      grab = true;
      bVoz.classList.add("rec");
      st.textContent = "🔴 Grabando voz (máx 60s)...";
      timerVoz = setTimeout(() => { if (grab) { rec.stop(); grab = false; bVoz.classList.remove("rec"); } }, 60000);
    } catch { alert("Activa el permiso de micrófono."); }
  } else {
    rec.stop(); grab = false; bVoz.classList.remove("rec");
  }
};

// Videomensaje instantáneo de 60s
let camStream = null, camRec = null, camChunks = new Array(), camInt = null;
const modalCam = document.getElementById("modalCam");
const prevCam = document.getElementById("prevCam");

document.getElementById("bCam").onclick = async () => {
  if (!nom) return checkNom();
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
    prevCam.srcObject = camStream;
    modalCam.style.display = "flex";
    camChunks = new Array();
    camRec = new MediaRecorder(camStream);
    camRec.ondataavailable = (e) => camChunks.push(e.data);
    camRec.onstop = async () => {
      clearInterval(camInt);
      modalCam.style.display = "none";
      st.textContent = "⏳ Enviando videomensaje...";
      const url = await subir(new Blob(camChunks, { type: "video/mp4" }));
      if (url) env({ a: nom, t: "vmsg", c: url, h: hr() });
      st.textContent = `● En línea: ${avatar} ${nom}`;
      camStream.getTracks().forEach((t) => t.stop());
    };
    camRec.start();
    let seg = 0;
    document.getElementById("cronoCam").textContent = "00:00 / 01:00";
    camInt = setInterval(() => {
      seg++;
      document.getElementById("cronoCam").textContent = `00:${String(seg).padStart(2, "0")} / 01:00`;
      if (seg >= 60 && camRec.state === "recording") camRec.stop();
    }, 1000);
  } catch { alert("Activa los permisos de cámara y micrófono."); }
};

document.getElementById("btnStopCam").onclick = () => { if (camRec && camRec.state === "recording") camRec.stop(); };
document.getElementById("btnCancelCam").onclick = () => {
  clearInterval(camInt);
  if (camStream) camStream.getTracks().forEach((t) => t.stop());
  modalCam.style.display = "none";
};

// 6. PINTAR MENSAJES, REACCIONES Y TRADUCCIÓN
function pintar(id, d) {
  const mio = d.uid ? (d.uid === miId) : (d.a === nom);
  const div = document.createElement("div");
  div.id = "m-" + id;
  div.className = "msg" + (mio ? " yo" : "");

  let citaHTML = "";
  if (d.cita) {
    citaHTML = `<div class="cita-box"><strong>${d.cita.autor}:</strong> ${d.cita.texto}</div>`;
  }

  let cuerpo = "";
  if (d.t === "txt") cuerpo = `<div class="txt-msg">${formatearTexto(d.c)}</div>`;
  else if (d.t === "img") cuerpo = `<img src="${d.c}">`;
  else if (d.t === "vid") cuerpo = `<video src="${d.c}" controls playsinline></video>`;
  else if (d.t === "vmsg") cuerpo = `<video class="circulo" src="${d.c}" controls playsinline></video>`;
  else if (d.t === "aud") cuerpo = `<audio src="${d.c}" controls></audio>`;
  else if (d.t === "doc") cuerpo = `<a class="doc-link" href="${d.c}" target="_blank">📄 ${d.nombreDoc || "Documento"}</a>`;

  let estadoHTML = "";
  if (mio && !modoNotas) {
    const infoVisto = Reflect.get(vistosMostrados, id);
    const tieneVistos = d.vistos && Object.keys(d.vistos).length > 0;
    if (infoVisto && Date.now() < infoVisto.hasta) {
      estadoHTML = ` <span id="chk-${id}" style="color:#15803d;font-weight:700;">👁️ Visto por ${infoVisto.lector}</span>`;
    } else if (tieneVistos) {
      estadoHTML = ` <span id="chk-${id}" style="color:#0284c7;font-weight:800;">✓✓</span>`;
    } else {
      estadoHTML = ` <span id="chk-${id}" style="color:#94a3b8;">✓</span>`;
    }
  }

  const tempIco = d.expira ? "⏳ " : "";
  const tradBtn = d.t === "txt" ? `<button type="button" class="m-ico btn-trad" title="Traducir">🌐</button>` : "";
  const delBtn = mio ? `<button type="button" class="m-ico del" data-id="${id}" title="Eliminar">🗑️</button>` : "";

  const emojis = ["👍", "❤️", "😂", "😮"];
  const reacs = d.reacciones || {};
  const reacHTML = emojis.map((em) => {
    const listaU = Object.values(reacs).filter((x) => x === em);
    const mia = Reflect.get(reacs, miId) === em;
    return `<button type="button" class="reac-btn ${mia ? "mia" : ""}" data-em="${em}">${em}${listaU.length ? " " + listaU.length : ""}</button>`;
  }).join("");

  div.innerHTML = `
    <div class="mh">
      <span class="aut">${d.av || "👤"} ${d.a}</span>
      <div class="m-btns">
        <button type="button" class="m-ico btn-citar" title="Responder">↩</button>
        ${tradBtn}
        ${delBtn}
      </div>
    </div>
    ${citaHTML}
    ${cuerpo}
    <div class="reacciones-bar">${reacHTML}</div>
    <div class="hr">${tempIco}${d.h}${estadoHTML}</div>
  `;

  div.querySelector(".btn-citar").onclick = () => {
    citaActual = { autor: d.a, texto: d.t === "txt" ? d.c.slice(0, 60) : `[${d.t.toUpperCase()}]` };
    document.getElementById("citaAutor").textContent = "Respondiendo a " + d.a;
    document.getElementById("citaTexto").textContent = citaActual.texto;
    document.getElementById("barraCita").style.display = "flex";
    document.getElementById("inTxt").focus();
  };

  if (d.t === "txt") {
    div.querySelector(".btn-trad").onclick = async () => {
      const boxTxt = div.querySelector(".txt-msg");
      boxTxt.style.opacity = "0.6";
      try {
        const res = await fetch(`https://translated.net{encodeURIComponent(d.c)}&langpair=Autodetect|es`);
        const json = await res.json();
        const trad = json.responseData?.translatedText;
        if (trad) boxTxt.innerHTML += `<div style="margin-top:6px;padding-top:5px;border-top:1px dashed #cbd5e1;font-size:12px;color:#475569">🌐 ${trad}</div>`;
// 6. PINTAR MENSAJES, REACCIONES Y TRADUCCIÓN
function pintar(id, d) {
  const mio = d.uid ? (d.uid === miId) : (d.a === nom);
  const div = document.createElement("div");
  div.id = "m-" + id;
  div.className = "msg" + (mio ? " yo" : "");

  let citaHTML = "";
  if (d.cita) {
    citaHTML = `<div class="cita-box"><strong>${d.cita.autor}:</strong> ${d.cita.texto}</div>`;
  }

  let cuerpo = "";
  if (d.t === "txt") cuerpo = `<div class="txt-msg">${formatearTexto(d.c)}</div>`;
  else if (d.t === "img") cuerpo = `<img src="${d.c}">`;
  else if (d.t === "vid") cuerpo = `<video src="${d.c}" controls playsinline></video>`;
  else if (d.t === "vmsg") cuerpo = `<video class="circulo" src="${d.c}" controls playsinline></video>`;
  else if (d.t === "aud") cuerpo = `<audio src="${d.c}" controls></audio>`;
  else if (d.t === "doc") cuerpo = `<a class="doc-link" href="${d.c}" target="_blank">📄 ${d.nombreDoc || "Documento"}</a>`;

  let estadoHTML = "";
  if (mio && !modoNotas) {
    const infoVisto = Reflect.get(vistosMostrados, id);
    const tieneVistos = d.vistos && Object.keys(d.vistos).length > 0;
    if (infoVisto && Date.now() < infoVisto.hasta) {
      estadoHTML = ` <span id="chk-${id}" style="color:#15803d;font-weight:700;">👁️ Visto por ${infoVisto.lector}</span>`;
    } else if (tieneVistos) {
      estadoHTML = ` <span id="chk-${id}" style="color:#0284c7;font-weight:800;">✓✓</span>`;
    } else {
      estadoHTML = ` <span id="chk-${id}" style="color:#94a3b8;">✓</span>`;
    }
  }

  const tempIco = d.expira ? "⏳ " : "";
  const tradBtn = d.t === "txt" ? `<button type="button" class="m-ico btn-trad" title="Traducir">🌐</button>` : "";
  const delBtn = mio ? `<button type="button" class="m-ico del" data-id="${id}" title="Eliminar">🗑️</button>` : "";

  const emojis = ["👍", "❤️", "😂", "😮"];
  const reacs = d.reacciones || {};
  const reacHTML = emojis.map((em) => {
    const listaU = Object.values(reacs).filter((x) => x === em);
    const mia = Reflect.get(reacs, miId) === em;
    return `<button type="button" class="reac-btn ${mia ? "mia" : ""}" data-em="${em}">${em}${listaU.length ? " " + listaU.length : ""}</button>`;
  }).join("");

  div.innerHTML = `
    <div class="mh">
      <span class="aut">${d.av || "👤"} ${d.a}</span>
      <div class="m-btns">
        <button type="button" class="m-ico btn-citar" title="Responder">↩</button>
        ${tradBtn}
        ${delBtn}
      </div>
    </div>
    ${citaHTML}
    ${cuerpo}
    <div class="reacciones-bar">${reacHTML}</div>
    <div class="hr">${tempIco}${d.h}${estadoHTML}</div>
  `;

  div.querySelector(".btn-citar").onclick = () => {
    citaActual = { autor: d.a, texto: d.t === "txt" ? d.c.slice(0, 60) : `[${d.t.toUpperCase()}]` };
    document.getElementById("citaAutor").textContent = "Respondiendo a " + d.a;
    document.getElementById("citaTexto").textContent = citaActual.texto;
    document.getElementById("barraCita").style.display = "flex";
    document.getElementById("inTxt").focus();
  };

  if (d.t === "txt") {
    div.querySelector(".btn-trad").onclick = async () => {
      const boxTxt = div.querySelector(".txt-msg");
      boxTxt.style.opacity = "0.6";
      try {
        const apiTrad = "https://mymemory.translated" + ".net/get?q=";
        const res = await fetch(`${apiTrad}${encodeURIComponent(d.c)}&langpair=Autodetect|es`);
        const json = await res.json();
        const trad = json.responseData?.translatedText;
        if (trad) {
          boxTxt.innerHTML += `<div style="margin-top:6px;padding-top:5px;border-top:1px dashed #cbd5e1;font-size:12px;color:#475569">🌐 ${trad}</div>`;
        }
      } catch {
        alert("No se pudo traducir ahora.");
      }
      boxTxt.style.opacity = "1";
    };
  }

  div.querySelectorAll(".reac-btn").forEach((b) => {
    b.onclick = () => {
      const em = b.dataset.em;
      const rutaBase = modoNotas ? `notas_${miId}` : "mensajes_clase";
      const actual = Reflect.get(reacs, miId);
      update(ref(db, `${rutaBase}/${id}/reacciones`), { [miId]: actual === em ? null : em });
    };
  });

  if (d.t === "img") {
    div.querySelector("img").onclick = () => {
      document.getElementById("imgFull").src = d.c;
      document.getElementById("visor").style.display = "flex";
    };
  }

  const bDel = div.querySelector(".del");
  if (bDel) {
    bDel.onclick = () => {
      if (confirm("¿Eliminar mensaje?")) {
        const rutaBase = modoNotas ? `notas_${miId}` : "mensajes_clase";
        remove(ref(db, `${rutaBase}/${id}`));
      }
    };
  }

  caja.appendChild(div);
  caja.scrollTop = caja.scrollHeight;
}
