(function () {
  'use strict';
  if (document.getElementById('zaloContactDialog')) return;
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'zalo-contact-launcher';
  launcher.textContent = 'Zalo';
  launcher.setAttribute('aria-label', 'Liên hệ Zalo Nguyễn Tuyến BĐS');
  launcher.setAttribute('aria-controls', 'zaloContactDialog');
  launcher.setAttribute('aria-haspopup', 'dialog');
  const dialog = document.createElement('dialog');
  dialog.id = 'zaloContactDialog';
  dialog.className = 'zalo-contact-dialog';
  dialog.setAttribute('aria-labelledby', 'zaloContactTitle');
  dialog.setAttribute('aria-describedby', 'zaloContactDescription');
  dialog.innerHTML = '<button class="zalo-contact-close" type="button" aria-label="Đóng popup liên hệ">×</button>' +
    '<span class="zalo-contact-mark" aria-hidden="true">Zalo</span><p class="zalo-contact-eyebrow">NGUYỄN TUYẾN BĐS</p>' +
    '<h2 id="zaloContactTitle">Tư vấn dự án qua Zalo</h2><p id="zaloContactDescription">Nhận bảng hàng và thông tin dự án phù hợp với nhu cầu của bạn.</p>' +
    '<strong class="zalo-contact-phone">0852 105 555</strong><a class="zalo-contact-chat" href="https://zalo.me/0852105555" target="_blank" rel="noopener noreferrer">Chat Zalo với Nguyễn Tuyến ↗</a>' +
    '<a class="zalo-contact-call" href="tel:0852105555">Gọi trực tiếp: 0852105555</a>';
  document.body.append(launcher, dialog);
  let opened = false;
  function remember() { try { sessionStorage.setItem('nguyentuyen_zalo_seen', '1'); } catch {} }
  function open() {
    if (dialog.open) return;
    opened = true;
    remember();
    dialog.showModal();
    dialog.querySelector('.zalo-contact-close').focus({ preventScroll: true });
  }
  launcher.onclick = open;
  dialog.querySelector('.zalo-contact-close').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => launcher.focus({ preventScroll: true }));
  let seen = false;
  try { seen = sessionStorage.getItem('nguyentuyen_zalo_seen') === '1'; } catch {}
  if (!seen) {
    const timer = setTimeout(() => {
      if (opened) return;
      if (document.hidden) { document.addEventListener('visibilitychange', showWhenVisible); return; }
      open();
    }, 1800);
    function showWhenVisible() {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', showWhenVisible);
      if (!opened) open();
    }
    window.addEventListener('pagehide', () => clearTimeout(timer), { once: true });
  }
})();
