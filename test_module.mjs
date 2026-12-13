try {
  await import('./js/config/Konstanta.js');
  console.log('1 OK: Konstanta');
  await import('./js/config/GeometriSimpang.js');
  console.log('2 OK: GeometriSimpang');
  await import('./js/entities/Kendaraan.js');
  console.log('3 OK: Kendaraan');
  await import('./js/engine/JalurSimulasi.js');
  console.log('4 OK: JalurSimulasi');
  await import('./js/engine/SimulasiEngine.js');
  console.log('5 OK: SimulasiEngine');
  console.log('IMPORT_OK');
} catch (err) {
  console.error('IMPORT_ERR:', err.message);
  console.error('  at', err.stack.split('\n')[1]);
}
