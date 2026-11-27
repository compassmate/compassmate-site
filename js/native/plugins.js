/**
 * Capacitor 插件解析（壳是远程加载模式，插件有两种可用形态）：
 *   1. Capacitor 原生桥注入的全局代理 window.Capacitor.Plugins.<Name>（快照页面实际运行形态）；
 *   2. 打包进前端的 @capacitor/* ESM 包（本地打包模式 / 开发调试时）。
 * 依次尝试，都不可用时返回 null，调用方必须能降级（浏览器预览、Node 测试）。
 */

const ESM_LOADERS = {
  LocalNotifications: () => import('@capacitor/local-notifications'),
  Share: () => import('@capacitor/share'),
  Filesystem: () => import('@capacitor/filesystem'),
  App: () => import('@capacitor/app'),
  Preferences: () => import('@capacitor/preferences'),
};

const cache = new Map();

export async function getPlugin(name) {
  if (cache.has(name)) return cache.get(name);
  let plugin = null;

  const bridge = globalThis.Capacitor?.Plugins?.[name];
  if (bridge) {
    plugin = bridge;
  } else if (ESM_LOADERS[name]) {
    try {
      const mod = await ESM_LOADERS[name]();
      plugin = mod[name] ?? mod.default ?? null;
    } catch {
      plugin = null;
    }
  }

  cache.set(name, plugin);
  return plugin;
}

/** 是否运行在 Capacitor 原生壳内（远程页桥已注入也算）。 */
export function isNativeShell() {
  return Boolean(globalThis.Capacitor?.isNativePlatform?.());
}
