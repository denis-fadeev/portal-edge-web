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

function decodeKey(key) {
  if (!/^[\w-]{87}$/.test(key)) throw new Error("Paste the full setup key from your Mac.");
  const bytes = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/") + "="), (ch) => ch.charCodeAt(0));
  if (bytes[0] !== 4) throw new Error("This setup key is invalid.");
  return bytes;
}

async function initialize() {
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  if (!standalone) {
    content("install").hidden = false;
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    status("Web notifications need a supported iPhone and an HTTPS connection.");
    return;
  }

  const form = content("subscribe");
  const button = form.querySelector("button");
  const keyField = content("key");
  const page = new URL("./?receive", location.href);
  await navigator.serviceWorker.register("./sw.js");
  const worker = await navigator.serviceWorker.ready;
  const manager = worker.pushManager;

  function showSubscription(subscription) {
    const bytes = new Uint8Array(subscription.options.applicationServerKey);
    const publicKey = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    content("code").value = JSON.stringify({ page: page.href, publicKey, subscription: subscription.toJSON() });
    content("subscription").hidden = false;
    form.hidden = true;
  }

  const existing = await manager.getSubscription();
  if (existing) showSubscription(existing);
  else form.hidden = false;
  button.disabled = false;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    status("");
    try {
      const key = decodeKey(keyField.value.trim());
      // Subscribe in the submit gesture so iOS can show the permission prompt.
      const subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      showSubscription(subscription);
    } catch (error) {
      status(error.name === "NotAllowedError"
        ? "Notifications are unavailable. Check this web app’s notification permission in Settings."
        : error.message);
    } finally {
      button.disabled = false;
    }
  });

  content("copy").addEventListener("click", async () => {
    const code = content("code");
    try {
      await navigator.clipboard.writeText(code.value);
      status("Setup code copied.");
    } catch {
      code.focus();
      code.select();
      status("Copy the selected code.");
    }
  });

  content("disconnect").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const subscription = await manager.getSubscription();
      await subscription?.unsubscribe();
      content("code").value = "";
      content("subscription").hidden = true;
      form.hidden = false;
      status("Notifications disabled.");
    } catch (error) {
      status(error.message);
    } finally {
      button.disabled = false;
    }
  });
}
