self.Geo = {
    solicitar: (contenedorEl) => new Promise((resolve) => {
        console.log('[Geo] STUB: devolviendo posición falsa');
        setTimeout(() => {
            resolve({ lat: 18.8503, lng: -99.2006, precisionMetros: 12, timestamp: Date.now() });
        }, 600);
    }),

    calidadSenal: (precisionMetros) => {
        if (precisionMetros <= 40) return 'buena';
        if (precisionMetros <= 100) return 'regular';
        return 'mala';
    }
};