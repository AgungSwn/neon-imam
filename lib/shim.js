'use strict';
const { tagPwa } = require('./pwa');
/*
 * Pengganti google.script.run / google.script.url / google.script.host di browser.
 * Disisipkan otomatis ke setiap halaman HTML.
 */
function kodeShim(fungsi) {
  return '<script>(function(){' +
    'if(window.google&&window.google.script&&window.google.script.__vercel)return;' +
    'var F=' + JSON.stringify(fungsi) + ';' +
    'function argumen(a){return Array.prototype.map.call(a,function(x){' +
      'if(typeof HTMLFormElement!=="undefined"&&x instanceof HTMLFormElement){var o={};Array.prototype.forEach.call(x.elements,function(el){if(!el.name||el.disabled)return;' +
      'if((el.type==="checkbox"||el.type==="radio")&&!el.checked)return;if(el.type==="file")return;o[el.name]=el.value;});return o;}' +
      'return typeof x==="function"?null:x;});}' +
    'function panggil(nama,args,ok,gagal,obj){' +
      'var body;try{body=JSON.stringify({f:nama,a:argumen(args)});}catch(e){setTimeout(function(){if(gagal)gagal(e,obj);},0);return;}' +
      'fetch("/api/rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:body,credentials:"same-origin"})' +
      '.then(function(r){return r.text().then(function(t){var j;try{j=JSON.parse(t);}catch(e){j={ok:false,e:r.status===413?"Data terlalu besar untuk dikirim (maks. 4,5 MB).":"Server error ("+r.status+")"};}return j;});})' +
      '.then(function(j){if(j.ok){if(ok)ok(j.v,obj);}else{var e=new Error(j.e||"Terjadi kesalahan");e.name="ScriptError";if(gagal)gagal(e,obj);else console.error(e);}})' +
      '.catch(function(e){var g=new Error("NetworkError: Koneksi gagal. "+(e&&e.message||""));if(gagal)gagal(g,obj);else console.error(g);});}' +
    'function buat(ok,gagal,obj){var r={' +
      'withSuccessHandler:function(f){return buat(f,gagal,obj);},' +
      'withFailureHandler:function(f){return buat(ok,f,obj);},' +
      'withUserObject:function(o){return buat(ok,gagal,o);}};' +
      'F.forEach(function(n){r[n]=function(){panggil(n,arguments,ok,gagal,obj);};});return r;}' +
    'function lokasi(){var p={},ps={};new URLSearchParams(location.search).forEach(function(v,k){if(!(k in p))p[k]=v;(ps[k]=ps[k]||[]).push(v);});' +
      'return{hash:location.hash.replace(/^#/,""),parameter:p,parameters:ps};}' +
    'window.google=window.google||{};' +
    'window.google.script={__vercel:true,run:buat(null,null,undefined),' +
      'url:{getLocation:function(cb){setTimeout(function(){cb(lokasi());},0);}},' +
      'host:{origin:location.origin,close:function(){try{window.close();}catch(e){}},setHeight:function(){},setWidth:function(){},editor:{focus:function(){}}},' +
      'history:{push:function(s,q,h){},replace:function(){},setChangeHandler:function(){}}};' +
    '})();</script>';
}

function sisipkanShim(html, fungsi) {
  html = String(html || '');
  const kode = kodeShim(fungsi);
  const m = html.match(/<head[^>]*>/i);
  if (m) return html.slice(0, m.index + m[0].length) + kode + html.slice(m.index + m[0].length);
  const h = html.match(/<html[^>]*>/i);
  if (h) return html.slice(0, h.index + h[0].length) + kode + html.slice(h.index + h[0].length);
  const d = html.match(/<!DOCTYPE[^>]*>/i);
  if (d) return html.slice(0, d.index + d[0].length) + kode + html.slice(d.index + d[0].length);
  return kode + html;
}

function halamanPenuh(isi, judul, meta, fungsi) {
  let html = sisipkanShim(isi, fungsi);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  let tambah = '';
  if (judul) {
    if (/<title[^>]*>[\s\S]*?<\/title>/i.test(html)) html = html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, '<title>' + esc(judul) + '</title>');
    else tambah += '<title>' + esc(judul) + '</title>';
  }
  (meta || []).forEach(([n, c]) => {
    const re = new RegExp('<meta[^>]+name=["\']' + n.replace(/[^\w-]/g, '') + '["\'][^>]*>', 'i');
    if (re.test(html)) html = html.replace(re, '<meta name="' + esc(n) + '" content="' + esc(c) + '">');
    else tambah += '<meta name="' + esc(n) + '" content="' + esc(c) + '">';
  });
  if (!/rel=["']manifest["']/i.test(html)) tambah += tagPwa;
  if (!/<meta[^>]+charset/i.test(html)) tambah = '<meta charset="UTF-8">' + tambah;
  if (tambah) {
    const m = html.match(/<head[^>]*>/i);
    if (m) html = html.slice(0, m.index + m[0].length) + tambah + html.slice(m.index + m[0].length);
    else html = tambah + html;
  }
  return html;
}

module.exports = { sisipkanShim, halamanPenuh };
