import { validateRows } from "./etl";

// The worker inherits an opaque origin from the sandbox. No app session or DB client is supplied.
export function runNotebook(tables, script) {
  Object.values(tables).forEach(validateRows);
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.sandbox = "allow-scripts";
    const channel = new MessageChannel();
    function finish({ data }) {
      clearTimeout(timer);
      frame.remove();
      channel.port1.close();
      if (data.error) reject(Error(data.error));
      else resolve(data);
    }
    const timer = setTimeout(
      () =>
        finish({
          data: {
            error:
              "Python timed out. Check runtime access or simplify the script.",
          },
        }),
      90000,
    );
    channel.port1.onmessage = finish;
    frame.onload = () =>
      frame.contentWindow.postMessage({ tables, script }, "*", [channel.port2]);
    frame.src = "/etl-runtime.html";
    document.body.appendChild(frame);
  });
}
