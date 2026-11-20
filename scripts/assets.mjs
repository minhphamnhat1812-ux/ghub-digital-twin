export const pages = ['vinhomes_ocean_park.html', 'index.html', 'admin.html', 'masteri_grand_coast.html', 'the_parkland.html', 'the_cityon.html', 'alluvia_city.html', 'vinhomes_global_gate.html', 'vinhomes_green_paradise.html', 'the_magnolia.html', 'vinhomes_king_park.html', 'vinhomes_hai_van_bay.html', 'vinhomes_global_gate_ha_long.html', 'maison_privee.html'];
export const scripts = ['oceanpark_data.js', 'data.js', 'blocks_data.js', 'house_generator.js', 'overlays.js', 'hsg_data.js', 'lep_data.js', 'mgc_data.js', 'mgc_3d_engine.js', 'parkland_data.js', 'parkland_3d_engine.js', 'cityon_data.js', 'cityon_3d_engine.js', 'alluvia_data.js', 'vgg_data.js', 'vgp_data.js', 'lot_roof_labels.js', 'vgp_360_viewer.js', 'magnolia_data.js', 'magnolia_3d_engine.js', 'kingpark_data.js', 'hvb_data.js', 'vhhl_data.js', 'ghub-3d-realism.js', 'olympic_landmarks_3d.js', 'app.js', 'cms_sync_engine.js', 'maison_app.js', 'maison_layout_view.js'];
export const mediaPattern = /^(?:oceanpark_|alluvia_|cityon_|mgc_|parkland_|vgg_|vgp_|magnolia_|kingpark_|hvb_|vhhl_|maison_|hsg_|lep_).+\.(?:jpg|png|webp|glb)$/;
scripts.push('project_data_adapter.js');
scripts.push('site_runtime.js');
scripts.push('inventory_geometry.js', 'project_inventory.js');
scripts.push('inventory_catalog.js', 'inventory_hub_page.js');
scripts.push('contact_zalo.js');

export const generatedBundles = {
  'vendor_three.js': 'src/vendor_three.mjs',
  'maison_model.js': 'src/maison_model.mjs',
  'oceanpark_scene.js': 'src/oceanpark_scene.mjs'
};
