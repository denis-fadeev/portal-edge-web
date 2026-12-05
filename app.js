const content = (id) => document.getElementById(id);
const receiving = document.documentElement.classList.contains("receive-page");
const receiverURL = "portal-edge://receive";

if (receiving) {
  content("receive").hidden = false;
  const button = content("open-receiver");
  button.addEventListener("click", openReceiver);
  if (navigator.standalone === true) {
    const attemptRedirect = () => {
      try {
        openReceiver();
      } finally {
        setTimeout(() => { button.hidden = false; }, 1_000);
      }
    };
    if (document.visibilityState === "visible") attemptRedirect();
    else document.addEventListener("visibilitychange", attemptRedirect, { once: true });
  } else {
    button.hidden = false;
  }
} else {
  content("setup").hidden = false;
  initialize().catch((error) => status(error.message));
}

function openReceiver() {
  location.assign(receiverURL);
}

function status(message) {
  content("status").textContent = message;
}

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function newSigningKey() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]
  );
  const [point, jwk] = await Promise.all([
    crypto.subtle.exportKey("raw", pair.publicKey),
    crypto.subtle.exportKey("jwk", pair.privateKey),
  ]);
  return { publicKey: encode(new Uint8Array(point)), privateKey: jwk.d, point };
}

async function initialize() {
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  if (!standalone) {
    content("install").hidden = false;
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    status("Web notifications are unavailable. Open this page from the Home Screen on your iPhone.");
    return;
  }

  const allow = content("allow");
  const setupPage = content("setup");
  const connect = content("connect");
  const disconnect = content("disconnect");
  const keyStorage = "portal-web-push-signing-key";
  const page = new URL("./?receive", location.href).href;
  await navigator.serviceWorker.register("./sw.js");
  const worker = await navigator.serviceWorker.ready;
  const manager = worker.pushManager;
  let subscription = await manager.getSubscription();
  let key;

  async function updateSetup() {
    content("setup-title").textContent = subscription === null ? "Allow Notifications" : "Notifications";
    allow.hidden = subscription !== null;
    content("subscription").hidden = subscription === null;
    if (subscription === null) {
      allow.disabled = true;
      key = await newSigningKey();
      allow.disabled = false;
    }
  }

  function connectToMac() {
    try {
      const publicKey = encode(new Uint8Array(subscription.options.applicationServerKey));
      const savedKey = JSON.parse(localStorage.getItem(keyStorage) ?? "null");
      const registration = { page, publicKey, subscription: subscription.toJSON() };
      const setup = { registration, privateKey: savedKey?.publicKey === publicKey ? savedKey.privateKey : undefined };
      // The fragment is passed to the native app without a request to the website host.
      const payload = encode(new TextEncoder().encode(JSON.stringify(setup)));
      location.assign(`portal-edge://notifications#${payload}`);
    } catch {
      status("Couldn’t open Portal. Make sure it’s installed and try again.");
    }
  }

  function connectAutomatically() {
    connect.hidden = true;
    connectToMac();
    setTimeout(() => { connect.hidden = false; }, 1_000);
  }

  allow.addEventListener("click", async () => {
    allow.disabled = true;
    setupPage.classList.add("requesting-permission");
    status("");
    try {
      localStorage.setItem(keyStorage, JSON.stringify({ publicKey: key.publicKey, privateKey: key.privateKey }));
      // iOS needs this call inside the tap that grants notification permission.
      subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key.point });
    } catch (error) {
      status(error.name === "NotAllowedError"
        ? "Allow notifications for this Home Screen app in iPhone Settings."
        : "Couldn’t enable notifications. Try again.");
    } finally {
      setupPage.classList.remove("requesting-permission");
      allow.disabled = false;
    }
    if (subscription !== null) {
      await updateSetup();
      connectAutomatically();
    }
  });

  connect.addEventListener("click", connectToMac);

  disconnect.addEventListener("click", async () => {
    disconnect.disabled = true;
    try {
      if (!await subscription.unsubscribe() && await manager.getSubscription()) {
        throw new Error("Unsubscribe failed");
      }
      subscription = null;
      localStorage.removeItem(keyStorage);
      await updateSetup();
      status("Notifications are off.");
    } catch {
      status("Couldn’t turn off notifications. Try again.");
    } finally {
      disconnect.disabled = false;
    }
  });

  await updateSetup();
  if (subscription !== null) {
    if (Notification.permission === "denied") {
      status("Allow notifications for Portal in iPhone Settings.");
    } else {
      connectAutomatically();
    }
  }
}
