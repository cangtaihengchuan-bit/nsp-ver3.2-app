const expression = process.argv.slice(2).join(" ");
if (!expression) throw new Error("Provide a JavaScript expression");

(async () => {
  const targets = await fetch(process.env.CDP_ENDPOINT || "http://127.0.0.1:9222/json").then((response) => response.json());
  const target = targets.find((item) => item.type === "page");
  if (!target) throw new Error("Android WebView target was not found");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once:true });
    socket.addEventListener("error", reject, { once:true });
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id !== 1) return;
    if (message.result?.exceptionDetails) {
      console.error(message.result.exceptionDetails.exception?.description || message.result.exceptionDetails.text || "Evaluation failed");
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(message.result?.result?.value));
    }
    socket.close();
  });
  socket.send(JSON.stringify({
    id:1,
    method:"Runtime.evaluate",
    params:{ expression,returnByValue:true,awaitPromise:true }
  }));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
