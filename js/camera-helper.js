function fotoFalsa() {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#9aa4ae';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = '48px sans-serif';
    ctx.fillText('FOTO DE PRUEBA', 220, 310);
    return canvas.toDataURL('image/jpeg', 0.7);
}

self.Camara = {
    solicitar: (contenedorEl) => new Promise((resolve) => {
        console.log('[Camara] STUB: devolviendo foto falsa');
        setTimeout(() => resolve(fotoFalsa()), 600);
    }),

    comprimir: (fuente, anchoMax = 800, calidad = 0.7) => Promise.resolve(fotoFalsa())
};