const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {version} = require('../../package.json');
const icon = require('./icons');
const css = name => readFileSync(join(__dirname,name+'.css'),'utf8');
const common = css('web');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function normalize(text) {
  return String(text).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').trim();
}
const brand=`<a class="brand" href="/" aria-label="RAPTOR – Trang chủ"><img src="/dashboard/logo.jpg?size=icon" alt=""><b>RAPTOR</b></a>`;
const switchTheme=`<button id="theme-btn" class="square" aria-label="Đổi giao diện sáng tối" title="Đổi giao diện sáng tối">${icon('sun')}${icon('moon')}</button>`;

function shell(title,body,extra='',styles='',kind='admin') {
  return `<!doctype html>
<html lang="vi"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>${esc(title)} · RAPTOR</title>
<link rel="icon" href="/dashboard/logo.jpg?size=icon">
<style>${common}${styles}</style>
</head><body class="${kind}">
<script>try{if(document.body.classList.contains('admin')&&localStorage.getItem('raptor-theme')==='light')document.body.classList.add('light')}catch{}</script>
${body}
<div id="toast" role="status"></div><div id="errbox" role="alert"></div>
<script>
let toastTimer;
function toast(message) {
  const el=document.getElementById('toast');
  el.textContent=message;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.textContent=''},5500);
}
window.addEventListener('error',e=>{
  if(e.message)document.getElementById('errbox').textContent='Có lỗi khi hiển thị. Tải lại trang để thử lại.';
});
document.getElementById('theme-btn')?.addEventListener('click',()=>{
  const light=document.body.classList.toggle('light');
  try{localStorage.setItem('raptor-theme',light?'light':'dark')}catch{}
});
</script>${extra}</body></html>`;
}
module.exports={shell,brand,icon,switchTheme,version,esc,normalize,css};
