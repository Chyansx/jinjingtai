const { contextBridge, ipcRenderer } = require("electron");
const active = !process.argv.includes("--jinjingtai-prototype");
const sync = (method, ...args) => {
  const response = ipcRenderer.sendSync("jinjingtai:" + method, ...args);
  if (!response?.ok) throw Error(response?.error || "LOCAL_OPERATION_FAILED");
  return response.value;
};
contextBridge.exposeInMainWorld("jinjingtai", {
  close: () => ipcRenderer.send("jinjingtai:close-approved"),
  integration: active,
  call: sync,
  pollStatus: (previous) =>
    ipcRenderer.invoke("jinjingtai:poll-status", previous),
  previewDay: (date, libraryId, revision) =>
    ipcRenderer.invoke("jinjingtai:preview", date, libraryId, revision),
  maintenance: (action, libraryId) =>
    ipcRenderer.invoke("jinjingtai:maintenance", action, libraryId),
  connect: (libraryId) => ipcRenderer.invoke("jinjingtai:connect", libraryId),
  checkConnection: (libraryId) =>
    ipcRenderer.invoke("jinjingtai:check-connection", libraryId),
  attachment: (libraryId, editSession) =>
    ipcRenderer.invoke("jinjingtai:attachment", libraryId, editSession),
  cancelAttachment: (editSession) =>
    ipcRenderer.send("jinjingtai:cancel-attachment", editSession),
  openAttachment: (id, libraryId) =>
    ipcRenderer.invoke("jinjingtai:open-attachment", id, libraryId),
});
