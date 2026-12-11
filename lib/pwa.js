'use strict';
// Tag agar halaman bisa dipasang sebagai aplikasi (PWA): manifest, ikon, warna, service worker.
// Berkasnya ada di folder public/ (manifest.webmanifest, sw.js, offline.html, ikon/).
const WARNA = '#D97706';
const NAMA = 'Dasbor Imam';
const tagPwa = '<link rel="manifest" href="/manifest.webmanifest">' +
  '<link rel="icon" type="image/png" sizes="192x192" href="/ikon/ikon-192.png"><link rel="icon" type="image/svg+xml" href="/ikon/ikon.svg"><link rel="icon" type="image/png" sizes="32x32" href="/favicon.png">' +
  '<link rel="apple-touch-icon" href="/ikon/apple-touch-icon.png">' +
  '<meta name="theme-color" content="' + WARNA + '"><meta name="mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="' + NAMA + '">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">' +
  '<meta name="robots" content="noindex">' +
  '<script>if("serviceWorker"in navigator&&window.top===window.self)window.addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){});});</script>';
module.exports = { tagPwa };
