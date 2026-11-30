/**
 * Registro de los leads de la web en el CRM (API de Ancosur Leads).
 *
 * Todos los formularios del sitio llegan aquí. El lead se normaliza y se envía a
 * POST {CRM_API_URL}/api/integraciones/leads con la clave X-API-Key, que solo
 * vive en el servidor: nunca llega al navegador.
 *
 * Variables de entorno (servidor):
 *   CRM_API_URL  URL de la API del CRM (por defecto https://api.ancosur.com)
 *   CRM_API_KEY  una de las claves de INTEGRATION_API_KEYS de esa API
 *
 * Respaldo: si falta la clave, el CRM la rechaza o no responde, el lead va por
 * el camino anterior (/api/formularios) para no perderlo. Los errores de datos
 * del cliente no van al respaldo.
 */

type Datos = Record<string, unknown>;

const TIEMPO_MAXIMO = 15_000;
const CRM_POR_DEFECTO = "https://api.ancosur.com";
const RESPALDO_POR_DEFECTO = "https://ancosur-api-production.up.railway.app";

const esObjeto = (v: unknown): v is Datos => typeof v === "object" && v !== null && !Array.isArray(v);

const texto = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

const unaLinea = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);

/** Celular peruano de 9 dígitos con prefijo +51; otros números con «+» se respetan. */
function telefono(v: string): string {
  const d = v.replace(/\D/g, "");
  if (/^9\d{8}$/.test(d)) return `+51${d}`;
  if (/^519\d{8}$/.test(d)) return `+${d}`;
  return v.trim().startsWith("+") && d.length >= 8 ? `+${d}` : "";
}

function correo(v: string): string {
  const e = v.toLowerCase().replace(/\s/g, "");
  return /^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/.test(e) ? e.slice(0, 120) : "";
}

const dni = (v: string) => (/^\d{8}$/.test(v.replace(/\D/g, "")) ? v.replace(/\D/g, "") : "");

/** Campos que ya van en columnas propias del lead: no se repiten como preguntas. */
const PRINCIPALES = new Set(["nombre", "telefono", "email", "dni", "campania", "anuncio", "fuente_id", "website"]);

/** Arma el lead en el formato normalizado que acepta el CRM. */
function aLeadCRM(d: Datos) {
  const proyecto = unaLinea(texto(d.proyecto), 80) || "Zagari Resort Club";
  const formulario = unaLinea(texto(d.nombre_formulario), 120) || "Formulario web Zagari";

  const preguntas: Record<string, string> = { formulario };
  for (const [k, v] of Object.entries(d)) {
    if (PRINCIPALES.has(k) || k === "nombre_formulario") continue;
    const valor = texto(v);
    if (valor) preguntas[k] = valor.slice(0, k === "mensaje" ? 1000 : 500);
  }

  return {
    nombre: unaLinea(texto(d.nombre), 80),
    telefono: telefono(texto(d.telefono)),
    email: correo(texto(d.email)),
    dni: dni(texto(d.dni)),
    fecha_hora: new Date().toISOString(),
    origen: "Página web",
    campana: unaLinea(texto(d.campania) || proyecto, 120),
    anuncio: unaLinea(texto(d.anuncio) || proyecto, 120),
    id_externo: `web-zagari:${crypto.randomUUID()}`,
    preguntas_adicionales: preguntas,
  };
}

function responder(status: number, ok: boolean, mensaje: string) {
  return Response.json({ ok, mensaje }, { status });
}

async function enviar(url: string, cuerpo: unknown, cabeceras: Record<string, string> = {}) {
  const control = new AbortController();
  const plazo = setTimeout(() => control.abort(), TIEMPO_MAXIMO);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...cabeceras },
      body: JSON.stringify(cuerpo),
      cache: "no-store",
      signal: control.signal,
    });
  } finally {
    clearTimeout(plazo);
  }
}

/** Camino anterior: la API de formularios, con el cuerpo tal como lo envió el sitio. */
async function respaldo(cuerpo: Datos) {
  const base = (process.env.NEXT_PUBLIC_LEADS_API?.trim() || RESPALDO_POR_DEFECTO).replace(/\/+$/, "");
  try {
    const res = await enviar(`${base}/api/formularios`, cuerpo);
    if (res.ok) return responder(200, true, "¡Gracias! Un asesor se contactará contigo.");
    console.error("[CRM] El camino anterior tampoco registró el lead.", { status: res.status });
    return responder(res.status === 429 ? 429 : res.status >= 500 ? 502 : 422, false, "No pudimos registrar tus datos.");
  } catch (e) {
    console.error("[CRM] No se pudo conectar con el camino anterior.", { error: e instanceof Error ? e.message : String(e) });
    return responder(502, false, "El servidor no está disponible ahora mismo.");
  }
}

type ResultadoCRM = { resultado?: string; lead_id?: number | null; errores?: string[] };

export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return responder(400, false, "No se pudieron leer los datos del formulario.");
  }
  if (!esObjeto(cuerpo)) return responder(400, false, "No se pudieron leer los datos del formulario.");
  // Trampa para bots: «website» va oculto en los formularios; una persona no lo llena.
  if (texto(cuerpo.website)) return responder(200, true, "¡Gracias! Un asesor se contactará contigo.");

  const lead = aLeadCRM(cuerpo);
  if (!lead.nombre) return responder(422, false, "Escribe tu nombre.");
  if (!lead.telefono && !lead.email) return responder(422, false, "Escribe un celular de 9 dígitos o un correo válido.");

  const clave = process.env.CRM_API_KEY?.trim();
  if (!clave) {
    console.error("[CRM] Falta configurar CRM_API_KEY: el lead va por el camino anterior.");
    return respaldo(cuerpo);
  }

  const url = (process.env.CRM_API_URL?.trim() || CRM_POR_DEFECTO).replace(/\/+$/, "");
  try {
    const res = await enviar(`${url}/api/integraciones/leads`, lead, { "X-API-Key": clave });
    const datos = (await res.json().catch(() => null)) as { data?: { resultados?: ResultadoCRM[] } } | null;
    const r = datos?.data?.resultados?.[0];
    // creado = lead nuevo; reingreso = ya existía y se suma la consulta; duplicado = reenvío del mismo formulario.
    if (res.ok && r && ["creado", "reingreso", "duplicado"].includes(r.resultado ?? "")) {
      return responder(200, true, "¡Gracias! Un asesor se contactará contigo.");
    }
    if (res.status === 401 || res.status === 403 || res.status >= 500) {
      console.error("[CRM] El CRM no está disponible: el lead va por el camino anterior.", { status: res.status });
      return respaldo(cuerpo);
    }
    console.error("[CRM] El CRM no registró el lead.", { status: res.status, resultado: r?.resultado, errores: r?.errores });
    return responder(422, false, r?.errores?.[0] ?? "Revisa tu nombre, celular y correo, por favor.");
  } catch (e) {
    console.error("[CRM] No se pudo conectar con el CRM: el lead va por el camino anterior.", {
      error: e instanceof Error ? e.message : String(e),
    });
    return respaldo(cuerpo);
  }
}
