const receivePage = new URL("./?receive", self.registration.scope).href;

self.addEventListener("push", (event) => {
  let body = "Open Portal Edge to check for files.";
  try {
    const message = event.data?.json();
    if (typeof message?.notification?.body === "string") body = message.notification.body;
  } catch {
    // Older browsers still need a visible notification for every delivered push.
  }
  event.waitUntil(self.registration.showNotification("Portal Edge", {
    body,
    icon: new URL("./icon.png", self.registration.scope).href,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(receivePage));
});
