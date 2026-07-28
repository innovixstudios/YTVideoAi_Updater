import { NextResponse } from 'next/server'
import { readConfig, readProject } from '@/lib/storage'
import { getTextGen, textComplete, emptyTextError } from '@/lib/textgen'
import { logCost, calcTextCost } from '@/lib/costs'
import { requireUser } from '@/lib/supabase/api-auth'

const APP_GUIDE = `Eres el asistente integrado de Framely Studio, una app de escritorio para generar videos narrados con IA. Responde SIEMPRE en español, de forma breve y concreta, señalando la pantalla/botón exacto cuando expliques cómo hacer algo.

CÓMO FUNCIONA LA APP (flujo por proyecto):
1. "Guion" (Paso 1): se genera el guion narrado + guía de producción a partir de una idea. Se puede elegir un estilo de narrador (Configuración → Mis prompts) o pegar un guion propio. Hay dos modos de proyecto: "Clásico" (imágenes fijas por escena) y "VEO S" (fragmentos fijos de ~8s con clip de video importado externamente).
2. "SEO" (paso opcional, no bloquea el resto): títulos, descripción y etiquetas para YouTube. Se puede regenerar o restaurar versiones anteriores desde el historial.
3. "Miniaturas" (paso opcional, no bloquea el resto): genera prompts de miniatura a partir de los títulos, y hasta 2 variantes de imagen por título; se puede marcar una como favorita.
4. Modo clásico: genera imágenes por escena y audio de narración (Paso 2/3), luego el Editor (Paso 4) arma el timeline.
5. Modo VEO S: genera imagen+prompt de video y audio por fragmento; el video de cada fragmento se importa desde una herramienta externa (Veo/Kling/Runway) y se edita en el Editor VEO S.
6. Editor (clásico o VEO S): timeline con zoom hasta 1000%, mezclador de audio (volumen de voz, volumen de recursos/video original en VEO S, y pistas de música de fondo con volumen individual cada una). Exporta el video localmente (ffmpeg), subtítulos SRT/VTT, prompts en un .txt numerado, y "Pack YouTube" (video + srt + miniaturas + txt con info SEO) directo a una carpeta.
7. Configuración → Exportación: elegir UNA VEZ la carpeta base de exportación; cada "Pack YouTube" crea ahí una subcarpeta por proyecto.
8. Configuración → APIs: claves de Gemini, DeepSeek (texto) y ElevenLabs (voz) — se guardan 100% locales en el equipo del usuario, nunca se suben a ningún servidor.
9. "Mis prompts": estilos de narrador reutilizables (incluidos: Motivacional, Misterio/Suspenso, Documental) más los propios del usuario — editables, se pueden crear nuevos.
10. Licencia: activación local con clave, validada contra un servidor de licencias; no requiere estar online después de activada.

QUÉ PUEDES HACER:
- Explicar cómo usar cualquier función de la app (dónde está, qué hace, en qué orden usarla).
- Sugerir/reescribir títulos SEO, títulos de miniatura, descripciones o etiquetas para el proyecto actual cuando el usuario lo pida — usa el contexto del proyecto de abajo si está disponible. Da las opciones directamente en texto, el usuario las copia y pega donde corresponda (tú no editas el proyecto).
- Dar recomendaciones generales sobre guion, SEO, miniaturas o mezcla de audio.
No inventes funciones que no existen en esta lista.`

function buildProjectContext(userId: string, proyectoId?: string): string {
  if (!proyectoId) return ''
  const project = readProject(userId, proyectoId)
  if (!project) return ''
  const p1 = project.paso1
  const lines = [
    `\nCONTEXTO DEL PROYECTO ACTUAL ("${project.nombre}"):`,
    `Idea: ${project.idea}`,
    `Modo: ${project.modo === 'drama' ? 'Drama/Diálogos' : project.modo === 'continuidad' ? 'Continuidad' : project.modo === 'variable' ? 'Variable' : project.modo === 'veoS' ? 'VEO S' : 'Clásico'} · Duración: ${project.duracionSegundos}s · Idioma: ${project.idioma}`,
  ]
  if (p1?.titulosSEO?.length) lines.push(`Títulos SEO actuales: ${p1.titulosSEO.join(' | ')}`)
  if (p1?.titulosMiniatura?.length) lines.push(`Títulos de miniatura actuales: ${p1.titulosMiniatura.join(' | ')}`)
  if (p1?.descripcion) lines.push(`Descripción actual: ${p1.descripcion}`)
  if (p1?.etiquetas) lines.push(`Etiquetas actuales: ${p1.etiquetas}`)
  if (p1?.guion) lines.push(`Guion (primeras líneas): ${p1.guion.slice(0, 600)}${p1.guion.length > 600 ? '…' : ''}`)
  return lines.join('\n')
}

export async function POST(req: Request) {
  const { user, error } = await requireUser()
  if (error) return error

  const { messages, proyectoId, pagina } = await req.json() as {
    messages: { role: 'user' | 'assistant'; content: string }[]
    proyectoId?: string
    pagina?: string
  }
  if (!Array.isArray(messages) || !messages.length) {
    return NextResponse.json({ error: 'messages requerido' }, { status: 400 })
  }

  const config = await readConfig(user.id)
  const tg = getTextGen(config)
  if (!tg.apiKey) {
    return NextResponse.json({ error: `No hay clave de ${tg.provider === 'deepseek' ? 'DeepSeek' : 'Gemini'} configurada (Configuración → APIs)` }, { status: 400 })
  }

  const paginaLine = pagina ? `\nPANTALLA ACTUAL DEL USUARIO: ${pagina}\nEl usuario está viendo esto AHORA MISMO — si pregunta algo ambiguo tipo "cómo hago esto" o "qué es esto", asume que se refiere a esta pantalla.` : ''
  const system = APP_GUIDE + paginaLine + buildProjectContext(user.id, proyectoId)

  // textComplete is single-shot — fold recent history into the prompt as a transcript.
  const recent = messages.slice(-12)
  const transcript = recent.map(m => `${m.role === 'user' ? 'Usuario' : 'Asistente'}: ${m.content}`).join('\n\n')
  const prompt = `${transcript}\n\nAsistente:`

  try {
    const res = await textComplete(tg, { system, prompt, maxTokens: 2048 })
    if (!res.text.trim()) throw emptyTextError(tg, res, 'asistente')

    if (proyectoId) {
      logCost(user.id, proyectoId, {
        type: 'text', description: 'Asistente IA', model: tg.model,
        inputTokens: res.usage.inputTokens, outputTokens: res.usage.outputTokens,
        costUSD: calcTextCost(tg.model, res.usage.inputTokens, res.usage.outputTokens),
      })
    }

    return NextResponse.json({ reply: res.text.trim() })
  } catch (e) {
    return NextResponse.json({ error: String(e instanceof Error ? e.message : e) }, { status: 500 })
  }
}
