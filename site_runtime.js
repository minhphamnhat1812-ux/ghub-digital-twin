(function () {
  'use strict';
  window.GHUB_RUNTIME = {
    disposeThree(renderer, scenes) {
      const resources = new Set();
      for (const scene of scenes || []) scene?.traverse(object => {
        if (object.geometry) resources.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (!material) continue;
          resources.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
          for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) resources.add(uniform.value);
        }
      });
      for (const resource of resources) resource.dispose();
      renderer?.dispose();
    }
  };
  const notice = document.createElement('div');
  notice.className = 'site-price-notice';
  notice.innerHTML = 'Giá bán chỉ mang tính chất tham khảo. <span>Vui lòng liên hệ hotline: <a href="tel:+84946988866">094 698 88 66</a></span>';
  const style = document.createElement('style');
  style.textContent = '.site-price-notice{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:1000;background:rgba(255,255,255,.96);color:#334155;border:1px solid #e2e8f0;border-radius:12px;padding:7px 12px;font:500 11px/1.5 Inter,Arial,sans-serif;text-align:center;box-shadow:0 2px 12px #0001;max-width:calc(100vw - 20px);width:max-content;pointer-events:auto}.site-price-notice a{font-weight:800;color:#c2410c;text-decoration:none;white-space:nowrap}.site-price-notice span{white-space:nowrap}@media(max-width:600px){.site-price-notice{font-size:10px;padding:5px 9px;bottom:max(4px,env(safe-area-inset-bottom))}.site-price-notice span{display:block}}';
  document.head.appendChild(style);
  document.body.appendChild(notice);
})();
