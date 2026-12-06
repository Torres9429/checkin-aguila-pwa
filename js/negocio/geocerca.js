/* =========================================================
   geocerca.js — Distancia (Haversine) y decisión de geocerca
   RN-01: precisión válida (≤ 40 m) y fuera del radio → se bloquea el registro.
   RN-02: punto interior o precisión > 100 m → Plan B (código de zona).
   ========================================================= */

const RADIO_TIERRA_METROS = 6371000;
const PRECISION_MAXIMA_VALIDA = 40;    // m: con esta precisión la distancia es confiable
const PRECISION_LIMITE_PLAN_B = 100;   // m: arriba de esto el GPS no sirve (interiores)

const aRadianes = (grados) => grados * Math.PI / 180;

// Distancia entre dos coordenadas sobre la superficie de la Tierra (fórmula de Haversine)
function distanciaMetros(lat1, lng1, lat2, lng2) {
  const dLat = aRadianes(lat2 - lat1);
  const dLng = aRadianes(lng2 - lng1);

  // a = cuadrado de la mitad de la cuerda entre los dos puntos
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(aRadianes(lat1)) * Math.cos(aRadianes(lat2)) * Math.sin(dLng / 2) ** 2;

  // c = ángulo central en radianes
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return RADIO_TIERRA_METROS * c;
}

// intento: 1 la primera lectura; con precisión regular (41–100 m) se pide otra
// y al segundo intento se pasa a Plan B
function evaluarGeocerca(punto, posicion, intento = 1) {
  if (punto.esInteriorSinGPS) {
    return { resultado: 'plan_b', distancia: null, metrosFuera: 0, mensaje: 'Punto interior sin GPS: captura el código de zona rotulado en el muro.' };
  }

  const precision = posicion.precisionMetros;
  if (precision > PRECISION_LIMITE_PLAN_B) {
    return { resultado: 'plan_b', distancia: null, metrosFuera: 0, mensaje: `Señal GPS débil (±${precision} m): captura el código de zona.` };
  }

  const distancia = distanciaMetros(posicion.lat, posicion.lng, punto.latitudRef, punto.longitudRef);

  if (precision > PRECISION_MAXIMA_VALIDA) {
    return intento >= 2
      ? { resultado: 'plan_b', distancia, metrosFuera: 0, mensaje: `La precisión no mejoró (±${precision} m): captura el código de zona.` }
      : { resultado: 'reintentar', distancia, metrosFuera: 0, mensaje: `Precisión de ±${precision} m. Muévete a un lugar despejado e intenta otra vez.` };
  }

  if (distancia > punto.radioGeocercaMetros) {
    const metrosFuera = Math.round(distancia - punto.radioGeocercaMetros);
    return { resultado: 'fuera_de_rango', distancia, metrosFuera, mensaje: `Estás ${metrosFuera} m fuera del rango del punto (radio de ${punto.radioGeocercaMetros} m).` };
  }

  return { resultado: 'valido', distancia, metrosFuera: 0, mensaje: `Ubicación verificada: a ${Math.round(distancia)} m del punto (±${precision} m).` };
}

self.Geocerca = { distanciaMetros, evaluar: evaluarGeocerca };
