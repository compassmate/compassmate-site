"use strict";
/* ================================================================
 * §36 载荷解密（1.1）：快照数据文件的统一取数口。
 *
 * 载荷有两种形态，本模块双形态兼容：
 *   - 明文 JSON（现网 1.0 时代的发布形态）：解析后直接返回；
 *   - AES-256-GCM 信封（1.1 切换后的发布形态）：文件内容为
 *     {"cmenc":1,"alg":"AES-256-GCM","keyId":"…","iv":"<b64>","data":"<b64>"}
 *     拉到后在本地解密再解析。信封由 scripts/encrypt-snapshot.mjs 生成。
 *
 * 密钥来源（只在运行时经桥取得，永不写进网页代码）：
 *   1. 原生壳插件 PayloadKey.getKey()（1.1 起，密钥只存原生壳，见
 *      native/payload-key/PayloadKeyPlugin.swift）；
 *   2. window.__CM_PAYLOAD_KEY_B64——仅预发/本地验证夹具注入用
 *      （scripts/smoke-encrypted.mjs），生产页面没有任何代码设置它。
 * 两种都拿不到时：明文照常读；遇到信封则抛错、由调用方按加载失败处理
 * （失败关闭，不吐乱码数据）。
 *
 * 本文件是经典脚本，须在主脚本之前加载（index.html 里排在最前），因为
 * 主脚本引导阶段就会经 loadData 取数；src-native/deadlines.js（模块）
 * 则经 globalThis.CMPayload 共用同一入口。
 * ================================================================ */
(function () {
  var keyPromise = null;

  function b64ToBytes(b64) {
    var bin = atob(String(b64).replace(/\s+/g, ""));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function keyB64FromBridge() {
    try {
      var plug = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PayloadKey;
      if (plug && typeof plug.getKey === "function") {
        var r = await plug.getKey();
        if (r && typeof r.keyB64 === "string" && r.keyB64) return r.keyB64;
      }
    } catch (e) { /* 桥不可用/壳未配钥匙：落到下一来源 */ }
    if (typeof window.__CM_PAYLOAD_KEY_B64 === "string" && window.__CM_PAYLOAD_KEY_B64) {
      return window.__CM_PAYLOAD_KEY_B64;
    }
    return null;
  }

  function payloadKey() {
    if (!keyPromise) {
      keyPromise = (async function () {
        var b64 = await keyB64FromBridge();
        if (!b64) return null;
        var raw = b64ToBytes(b64);
        if (raw.length !== 32) throw new Error("payload key must be 32 bytes, got " + raw.length);
        return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
      })();
    }
    return keyPromise;
  }

  /* 拉 JSON：明文直解、信封解密。失败（网络/无钥匙/解密不符）一律抛错。 */
  async function fetchJson(url) {
    var res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error("payload fetch " + res.status + ": " + url);
    var parsed = JSON.parse(await res.text());
    if (!parsed || parsed.cmenc !== 1) return parsed;
    var key = await payloadKey();
    if (!key) throw new Error("encrypted payload but no payload key available: " + url);
    var plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(parsed.iv) }, key, b64ToBytes(parsed.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  window.CMPayload = {
    fetchJson: fetchJson,
    /* 预发自检用：当前环境能否拿到载荷密钥 */
    hasKey: function () { return payloadKey().then(function (k) { return !!k; }).catch(function () { return false; }); }
  };
})();
