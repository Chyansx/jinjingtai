const assert = require("node:assert/strict");

// Evaluated in the prototype renderer only. No desktop bridge or personal
// library is needed to verify the packaged assets and primary controls.
async function inspectPrototype(visitPages) {
  async function visible(selector) {
    const deadline = performance.now() + 5000;
    while (performance.now() < deadline) {
      const item = document.querySelector(selector);
      if (item?.checkVisibility()) return item;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error("Missing visible control: " + selector);
  }
  async function open(label, selector) {
    const button = Array.from(
      document.querySelectorAll(".sidebar button, .workbench-switch button"),
    ).find((b) => b.textContent.trim() === label);
    if (!button?.checkVisibility() || button.disabled)
      throw new Error("Missing navigation: " + label);
    button.click();
    await visible(selector);
    const pane = document.querySelector(".reading-pane");
    if (
      document.documentElement.scrollWidth > innerWidth ||
      pane.scrollWidth > pane.clientWidth + 1
    )
      throw new Error("Horizontal overflow: " + label);
  }
  await visible(".sidebar .search-launch");
  // A reused --qa profile may open on a different page.
  await open("工作台", ".workbench-switch");
  await open("今日", ".today-header");
  const day = await visible(".today-header input[type=date]");
  const input = await visible(".quick-compose input");
  if (
    !day.value ||
    !day.validity.valid ||
    day.disabled ||
    input.readOnly ||
    input.disabled
  )
    throw new Error("WORKSPACE_NOT_READY");
  const fonts = ["Jinjingtai Sans", "Jinjingtai Serif"];
  for (const family of fonts) {
    const faces = await document.fonts.load('16px "' + family + '"', "进境台");
    if (!faces.length || faces.some((face) => face.status !== "loaded"))
      throw new Error("FONT_LOAD_FAILED: " + family);
  }
  await document.fonts.ready;
  const images = [...document.images];
  if (!document.querySelector(".brand img")) throw new Error("MISSING_BRAND");
  await Promise.all(images.map((image) => image.decode()));
  if (images.some((image) => !image.complete || !image.naturalWidth))
    throw new Error("IMAGE_LOAD_FAILED");
  if (visitPages) {
    await open("日历", ".calendar-day.chosen");
    await open("项目", ".projects-layout");
    await open("回望", ".review-header");
    await open("设置", ".reading-pane > h1");
  }
  return { fonts, images: images.length, day: day.value };
}

exports.run = async (win, errors, visitPages = true) => {
  const ready = await win.webContents.executeJavaScript(
    `(${inspectPrototype.toString()})(${!!visitPages})`,
  );
  assert.deepEqual(errors, []);
  return ready;
};
