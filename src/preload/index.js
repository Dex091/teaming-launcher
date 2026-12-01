import { contextBridge, ipcRenderer } from 'electron'

const on = (ch) => (cb) => {
  const h = (_e, data) => cb(data)
  ipcRenderer.on(ch, h)
  return () => ipcRenderer.removeListener(ch, h)
}
const call = (ch) => (arg) => ipcRenderer.invoke(ch, arg)

contextBridge.exposeInMainWorld('teaming', {
  win: {
    min: () => ipcRenderer.send('win:min'),
    max: () => ipcRenderer.send('win:max'),
    close: () => ipcRenderer.send('win:close'),
    onState: on('win:state')
  },
  brand: () => ipcRenderer.invoke('brand:get'),
  skinHead: (name) => ipcRenderer.invoke('skin:head', name),
  skin: {
    get: () => ipcRenderer.invoke('skin:get'),
    save: (png, slim, cape) => ipcRenderer.invoke('skin:save', { png, slim, cape }),
    reset: () => ipcRenderer.invoke('skin:reset')
  },
  system: () => ipcRenderer.invoke('system:info'),
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (s) => ipcRenderer.invoke('settings:set', s)
  },
  versions: () => ipcRenderer.invoke('versions:list'),
  loaders: () => ipcRenderer.invoke('loaders:support'),
  ping: (address, port) => ipcRenderer.invoke('server:ping', { address, port }),
  openFolder: (sub) => ipcRenderer.invoke('open:folder', sub),
  crash: { open: () => ipcRenderer.invoke('crash:open'), copy: () => ipcRenderer.invoke('crash:copy') },
  openInstance: (profile, sub) => ipcRenderer.invoke('open:instance', { profile, sub }),
  openLink: (url) => ipcRenderer.invoke('open:link', url),
  mods: {
    search: call('mods:search'),
    install: call('mods:install'),
    list: call('mods:list'),
    remove: call('mods:remove'),
    toggle: call('mods:toggle'),
    categories: call('mods:categories'),
    project: call('mods:project'),
    versions: call('mods:versions'),
    updates: call('mods:updates'),
    onProgress: on('mods:progress')
  },
  inst: {
    list: call('inst:list'),
    create: call('inst:create'),
    update: call('inst:update'),
    remove: call('inst:delete'),
    worlds: call('inst:worlds')
  },
  pack: {
    status: () => ipcRenderer.invoke('pack:status'),
    install: () => ipcRenderer.invoke('pack:install'),
    onProgress: on('pack:progress')
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onState: on('update:state')
  },
  game: {
    launch: (profile, server) => ipcRenderer.invoke('game:launch', { profile, server }),
    kill: () => ipcRenderer.invoke('game:kill'),
    onProgress: on('game:progress'),
    onLog: on('game:log'),
    onState: on('game:state')
  }
})
