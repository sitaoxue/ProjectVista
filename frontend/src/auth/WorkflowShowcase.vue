<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import artwork from '../assets/workflow-sculpture.png'
import type { AuthMessages } from './messages'

const props = defineProps<{ copy: AuthMessages }>()
const canvas = ref<HTMLCanvasElement>()
const picture = ref<HTMLImageElement>()
const stageIndex = ref(0)
const reduced = ref(false)
const stages = computed(() => [
  [props.copy.collect, props.copy.collectNote],
  [props.copy.extract, props.copy.extractNote],
  [props.copy.review, props.copy.reviewNote],
])

// Bézier controls in the prototype's uncropped artwork coordinates.
const rail = [
  [[.298, .655], [.365, .621], [.402, .615], [.423, .571]],
  [[.423, .571], [.446, .520], [.468, .489], [.525, .464]],
  [[.525, .464], [.557, .444], [.630, .403], [.662, .359]],
  [[.662, .359], [.691, .321], [.728, .314], [.767, .284]],
] as const
const nodes = [0, .5, 1] as const
const imageAlignment = .48

let frame = 0
let observer: ResizeObserver | undefined
let motion: MediaQueryList | undefined
let context: CanvasRenderingContext2D | null = null
let width = 0
let height = 0
let density = 0
let previousTime: number | undefined
let phase = 0

function measure() {
  const layer = canvas.value
  if (!layer) return
  width = layer.clientWidth
  height = layer.clientHeight
  density = Math.min(window.devicePixelRatio || 1, 2)
  layer.width = Math.round(width * density)
  layer.height = Math.round(height * density)
  context?.setTransform(density, 0, 0, density, 0, 0)
}

function railPoint(progress: number, left: number, top: number, fittedWidth: number, fittedHeight: number): [number, number] {
  const segment = Math.min(Math.floor(progress * rail.length), rail.length - 1)
  const t = progress * rail.length - segment
  const s = 1 - t
  const [a, b, c, d] = rail[segment]
  const interpolate = (axis: 0 | 1) =>
    s ** 3 * a[axis] + 3 * s ** 2 * t * b[axis] + 3 * s * t ** 2 * c[axis] + t ** 3 * d[axis]
  return [left + interpolate(0) * fittedWidth, top + interpolate(1) * fittedHeight]
}

function drawHalo(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, alpha: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, `rgba(248,254,255,${alpha})`)
  gradient.addColorStop(.26, `rgba(110,220,255,${alpha * .73})`)
  gradient.addColorStop(1, 'rgba(56,147,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
}

function drawRail(ctx: CanvasRenderingContext2D, image: HTMLImageElement, progress: number) {
  // Match the responsive cover crop before applying the common artwork transform.
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
  const w = image.naturalWidth * scale
  const h = image.naturalHeight * scale
  const point = (position: number) => railPoint(position, (width - w) / 2, (height - h) * imageAlignment, w, h)
  const gentle = reduced.value
  const intensity = gentle ? .45 : 1
  const fade = phase < .87 ? 1 : (1 - phase) / .13
  const tailStart = Math.max(0, progress - (gentle ? .11 : .24))
  const pieces = 16
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'round'

  let previous = point(tailStart)
  for (let index = 1; index <= pieces; index++) {
    const weight = index / pieces
    const current = point(tailStart + (progress - tailStart) * weight)
    ctx.beginPath()
    ctx.moveTo(...previous)
    ctx.lineTo(...current)
    ctx.lineWidth = 3 + weight * 3
    ctx.strokeStyle = `rgba(60,171,255,${weight * .24 * intensity * fade})`
    ctx.stroke()
    ctx.lineWidth = 1.5 + weight * 1.5
    ctx.strokeStyle = `rgba(221,250,255,${weight * .83 * intensity * fade})`
    ctx.stroke()
    previous = current
  }

  for (const node of nodes) {
    const [x, y] = point(node)
    const proximity = Math.max(0, 1 - Math.abs(progress - node) * 7)
    const wave = Math.min(1, Math.max(0, (progress - node) * 7))
    const wavePhase = node === 1 ? Math.max(0, (phase - .81) / .19) : wave
    drawHalo(ctx, x, y, (gentle ? 10 : 13) + proximity * (gentle ? 5 : 13), (.16 + proximity * .48) * intensity)
    if (proximity > 0 && wavePhase < 1) {
      ctx.beginPath()
      ctx.arc(x, y, 5 + wavePhase * (gentle ? 7 : 23), 0, Math.PI * 2)
      ctx.lineWidth = 1.25
      ctx.strokeStyle = `rgba(157,230,255,${(1 - wavePhase) * proximity * .75 * intensity})`
      ctx.stroke()
    }
  }

  const [headX, headY] = previous
  drawHalo(ctx, headX, headY, gentle ? 13 : 22, .86 * intensity * fade)
  ctx.beginPath()
  ctx.arc(headX, headY, gentle ? 2.4 : 3.7, 0, Math.PI * 2)
  ctx.fillStyle = `rgba(246,254,255,${intensity * fade})`
  ctx.fill()
}

function animate(time: number) {
  if (previousTime !== undefined) {
    phase = (phase + Math.min(time - previousTime, 1000) / (reduced.value ? 9800 : 6600)) % 1
  }
  previousTime = time
  const progress = Math.min(1, phase / .87)
  stageIndex.value = progress < .32 ? 0 : progress < .81 ? 1 : 2

  if (density !== Math.min(window.devicePixelRatio || 1, 2)) measure()
  const image = picture.value
  if (context && width && height && image?.naturalWidth) drawRail(context, image, progress)
  frame = requestAnimationFrame(animate)
}

function updateMotion() {
  reduced.value = motion?.matches ?? false
}

onMounted(() => {
  motion = matchMedia('(prefers-reduced-motion: reduce)')
  updateMotion()
  motion.addEventListener('change', updateMotion)
  if (canvas.value) {
    context = canvas.value.getContext('2d')
    measure()
    observer = new ResizeObserver(measure)
    observer.observe(canvas.value)
  }
  frame = requestAnimationFrame(animate)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  motion?.removeEventListener('change', updateMotion)
})
</script>

<template>
  <aside class="auth-hero" aria-labelledby="auth-hero-title" :data-motion="reduced ? 'reduced' : 'full'">
    <div class="auth-hero-copy">
      <h1 id="auth-hero-title">{{ copy.heroFirst }}<span>{{ copy.heroSecond }}</span></h1>
      <p>{{ copy.heroNote }}</p>
    </div>
    <div class="auth-visual" aria-hidden="true">
      <div class="auth-artwork" :style="{ '--image-alignment': `${imageAlignment * 100}%` }">
        <img ref="picture" class="auth-hero-image" :src="artwork" alt="" draggable="false" />
        <canvas ref="canvas" class="auth-rail-light"></canvas>
      </div>
    </div>
    <div class="auth-journey">
      <span id="auth-journey-label" class="auth-journey-label">{{ copy.journey }}</span>
      <ol class="auth-stages" aria-labelledby="auth-journey-label">
        <li v-for="([label], index) in stages" :key="index" class="auth-stage" :aria-current="index === stageIndex ? 'step' : undefined">
          {{ label }}
        </li>
      </ol>
      <p class="auth-stage-description">{{ stages[stageIndex][1] }}</p>
    </div>
  </aside>
</template>
