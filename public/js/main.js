import { createNet } from "./net.js";
import { createApp } from "./ui/app.js";

const app = createApp({
  root: document.getElementById("hud"),
  net: createNet(),
  async loadView() {
    const { createView } = await import("./render/view.js");
    return createView(document.getElementById("view"));
  },
});
app.start();
