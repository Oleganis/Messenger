"use strict";

const status = document.getElementById("status");
const warn = document.getElementById("warn");
const notifyEl = document.getElementById("notify");
const testMicBtn = document.getElementById("testMic");
const createBtn = document.getElementById("createRoom");
const joinBtn = document.getElementById("joinRoom");
const hangupBtn = document.getElementById("hangup");
const roomIdInput = document.getElementById("roomId");
const creatorInfo = document.getElementById("creatorInfo");
const hiddenAudio = document.getElementById("hidden-audio");
const copyIdBtn = document.getElementById("copyId");

let peer, localStream, currentCall;
let creatorMode = false;

function createHiddenAudio(stream) {
  const a = document.createElement("audio");
  a.srcObject = stream;
  a.autoplay = true;
  a.controls = false;
  a.style.display = "none";
  hiddenAudio.appendChild(a);
  return a;
}

function showNotify(text) {
  notifyEl.innerText = text;
  notifyEl.style.display = "block";
  setTimeout(() => (notifyEl.style.display = "none"), 4500);
  if (window.Notification && Notification.permission === "granted") {
    try { new Notification("Voice Chat", { body: text }); } catch (e) {}
  }
}

async function ensureNotificationPermission() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") {
    try { await Notification.requestPermission(); } catch (e) {}
  }
}

// --- Test mic ---
testMicBtn.onclick = async () => {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    createHiddenAudio(s);
    status.innerText = "🎙️ Микрофон работает — вы слышите себя.";
    setTimeout(() => s.getTracks().forEach((t) => t.stop()), 2500);
  } catch (e) {
    status.innerText = "❌ Не удалось получить доступ к микрофону.";
  }
};

// --- Create room ---
createBtn.onclick = async () => {
  creatorMode = true;
  await ensureNotificationPermission();
  
  // ИСПОЛЬЗУЕМ СТАБИЛЬНЫЕ НАСТРОЙКИ
  peer = new Peer({
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    pingInterval: 5000 // Помогает поддерживать соединение живым
  });

  peer.on("open", (id) => {
    creatorInfo.innerHTML = `ID: <b>${id}</b>`;
    status.innerText = "Комната готова. Передайте ID родным.";
    warn.innerText = "Передавайте ID лично, не в открытых чатах.";
    copyIdBtn.style.display = "block"; // Show the copy button
    copyIdBtn.onclick = () => {
      navigator.clipboard.writeText(id).then(() => {
        showNotify("ID скопирован в буфер обмена!");
      }).catch(() => {
        showNotify("Не удалось скопировать ID.");
      });
    };
  });

  peer.on("connection", (conn) => {
    conn.on("data", async (data) => {
      if (data && data.type === "join") {
        showNotify(`Попытка подключения: ${conn.peer}`);
        try {
          conn.send({ type: "auth-ok" });
          status.innerText = `✅ Подключение с ${conn.peer} установлено.`;
          localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const cal = peer.call(conn.peer, localStream);
          currentCall = cal;
          cal.on("stream", (remote) => createHiddenAudio(remote));
          hangupBtn.style.display = "block";
          showNotify(`Подключено: ${conn.peer}`);
          status.innerText = "🔊 Соединение установлено";
        } catch (err) {
          status.innerText = "❌ Ошибка доступа к микрофону при ответе.";
          conn.send({ type: "auth-fail", reason: "mic" });
        }
      }
    });
  });

  peer.on("call", async (call) => {
    showNotify(`Входящий вызов от ${call.peer}`);
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      call.answer(localStream);
      currentCall = call;
      call.on("stream", (remote) => createHiddenAudio(remote));
      hangupBtn.style.display = "block";
      status.innerText = "🔊 Соединение установлено";
    } catch (err) {
      status.innerText = "❌ Ошибка доступа к микрофону при ответе.";
    }
  });

  peer.on("error", (err) => (status.innerText = "Ошибка Peer: " + err));
};

// --- Join room ---
joinBtn.onclick = async () => {
  const id = roomIdInput.value.trim();
  if (!id) return alert("Введите ID комнаты");

  // ИСПОЛЬЗУЕМ ТЕ ЖЕ НАСТРОЙКИ
  peer = new Peer({
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    pingInterval: 5000
  });

  peer.on("open", async () => {
    peer.on("call", (call) => {
      currentCall = call;
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then((stream) => {
          localStream = stream;
          call.answer(stream);
          call.on("stream", (remote) => createHiddenAudio(remote));
          hangupBtn.style.display = "block";
          status.innerText = "🔊 Соединение установлено";
        })
        .catch((err) => (status.innerText = "❌ Нет доступа к микрофону."));
    });

    const conn = peer.connect(id);

    conn.on("open", () => {
      conn.send({ type: "join", from: peer.id });
      status.innerText = "🔐 Уведомление отправлено создателю. Ждём ответа...";
    });

    conn.on("data", (d) => {
      if (d && d.type === "auth-ok") {
        status.innerText = "✅ Подключение успешно. Ждём входящего звонка...";
      } else if (d && d.type === "auth-fail") {
        status.innerText = "❌ Авторизация не прошла: " + (d.reason || "unknown");
        conn.close();
        peer.destroy();
      }
    });

    conn.on("error", (e) => (status.innerText = "Ошибка соединения: " + e));
  });

  peer.on("error", (err) => (status.innerText = "Ошибка Peer: " + err));
};

// --- Hangup ---
hangupBtn.onclick = () => {
  if (currentCall) currentCall.close();
  if (localStream) localStream.getTracks().forEach((t) => t.stop());
  status.innerText = "📴 Звонок завершён";
  hangupBtn.style.display = "none";
  if (peer) peer.destroy();
  creatorMode = false;
  hiddenAudio.innerHTML = "";
  creatorInfo.innerHTML = "";
};