<script setup lang="ts">
import {t} from '../language'
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {ElButton,ElDialog} from 'element-plus'
import {FullScreen,Minus,Plus} from '@element-plus/icons-vue'
import {layerNames,layers,newId,refName,type Dependency,type Mapping,type Plan,type Table} from './types'
const props=defineProps<{sources:Table[];writable:boolean}>()
const plan=defineModel<Plan>({required:true})
const emit=defineEmits<{model:[id:string]}>()
const all=computed(()=>[...props.sources,...plan.value.tables])
const allById=computed(()=>new Map(all.value.map(t=>[t.id,t])))
const chosen=ref(''), edgeKey=ref('')
const selected=computed(()=>allById.value.get(chosen.value))
interface Edge {source:string;target:string;mappings:Mapping[];dependencies:Dependency[]}
const edges=computed(()=>{
  const map=new Map<string,Edge>()
  function get(source:string,target:string){
    if(!allById.value.has(source)||!allById.value.has(target))return
    const key=source+'/'+target
    if(!map.has(key))map.set(key,{source,target,mappings:[],dependencies:[]})
    return map.get(key)
  }
  for(const m of plan.value.mappings) for(const source of new Set(m.sources.map(s=>s.tableId)))get(source,m.target.tableId)?.mappings.push(m)
  for(const d of plan.value.dependencies)get(d.source,d.target)?.dependencies.push(d)
  return map
})
const groups=computed(()=>layers.map(layer=>({layer,tables:plan.value.tables.filter(t=>t.layer===layer)})).filter(group=>group.tables.length))
const geometry=computed(()=>{
  const groupCount=groups.value.length
  const height=Math.max(360,...groups.value.map(g=>90+g.tables.length*90))
  const nodes=new Map<string,{x:number;y:number}>()
  groups.value.forEach((g,i)=>g.tables.forEach((t,j)=>{
    nodes.set(t.id,{x:i*242+20,y:60+(height-60-g.tables.length*78)/2+j*78})
  }))
  return {height,width:Math.max(242,groupCount*242),nodes}
})
const selectedEdges=computed(()=>[...edges.value.entries()].filter(([,e])=>e.source===chosen.value||e.target===chosen.value))
const detail=computed(()=>edges.value.get(edgeKey.value))
const graph=ref<HTMLDivElement>(),canvas=ref<HTMLCanvasElement>()
const zoom=ref(1),offset=ref({x:0,y:0}),fitted=ref(true)
let observer:ResizeObserver|undefined
let drag:{id:number;x:number;y:number;offsetX:number;offsetY:number}|undefined
function fit(){
  if(!graph.value)return
  const {width,height}=geometry.value
  const ratio=Math.min((graph.value.clientWidth-22)/width,(graph.value.clientHeight-22)/height,1.15)
  zoom.value=Math.max(ratio,.12)
  offset.value={x:(graph.value.clientWidth-width*zoom.value)/2,y:(graph.value.clientHeight-height*zoom.value)/2}
  fitted.value=true
}
function changeScale(factor:number){
  if(!graph.value)return
  const next=Math.max(.12,Math.min(2.5,zoom.value*factor)), centerX=graph.value.clientWidth/2, centerY=graph.value.clientHeight/2
  offset.value={x:centerX-(centerX-offset.value.x)*next/zoom.value,y:centerY-(centerY-offset.value.y)*next/zoom.value}
  zoom.value=next;fitted.value=false
}
function down(event:PointerEvent){
  if(event.button!==0||(event.target as HTMLElement).closest('button'))return
  drag={id:event.pointerId,x:event.clientX,y:event.clientY,offsetX:offset.value.x,offsetY:offset.value.y}
  graph.value?.setPointerCapture(event.pointerId)
}
function move(event:PointerEvent){
  if(!drag||drag.id!==event.pointerId)return
  offset.value={x:drag.offsetX+event.clientX-drag.x,y:drag.offsetY+event.clientY-drag.y};fitted.value=false
}
function draw(){
  const pen=canvas.value?.getContext('2d')
  if(!pen)return
  const {width,height,nodes}=geometry.value
  pen.clearRect(0,0,width,height)
  const stroke=chosen.value?'#a8b8ca':'#7087a5'
  for(const [,edge] of edges.value){
    const from=nodes.get(edge.source),to=nodes.get(edge.target)
    if(!from||!to)continue
    const forward=from.x<to.x, a=forward?from.x+202:from.x, z=forward?to.x:to.x+202
    const y1=from.y+25, y2=to.y+25
    const bend=from.x===to.x?a-16:(a+z)/2
    const emphasized=edge.source===chosen.value||edge.target===chosen.value
    pen.strokeStyle=pen.fillStyle=emphasized?'#075bfb':stroke
    pen.lineWidth=emphasized?2.4:1.7
    pen.beginPath();pen.moveTo(a,y1);pen.lineTo(bend,y1);pen.lineTo(bend,y2);pen.lineTo(z,y2);pen.stroke()
    const tip=from.x===to.x?1:forward?1:-1
    pen.beginPath();pen.moveTo(z,y2);pen.lineTo(z-8*tip,y2-4);pen.lineTo(z-8*tip,y2+4);pen.closePath();pen.fill()
  }
}
watch([geometry,edges,chosen],async()=>{await nextTick();draw();if(fitted.value)fit()})
onMounted(()=>{
  if(graph.value){observer=new ResizeObserver(()=>{if(fitted.value)fit()});observer.observe(graph.value)}
  fit();draw()
})
onBeforeUnmount(()=>observer?.disconnect())
const dependency=ref<Dependency>(),editing=ref(false)
function edit(edge?:Dependency){
  dependency.value=edge?{...edge}:{id:newId(),source:'',target:'',condition:''};editing.value=true
}
function save(){
  const d=dependency.value
  if(!d||!d.source||!d.target||!d.condition.trim())return
  const index=plan.value.dependencies.findIndex(item=>item.id===d.id)
  if(index===-1)plan.value.dependencies.push(d)
  else plan.value.dependencies[index]=d
  chosen.value=d.target;edgeKey.value=d.source+'/'+d.target;editing.value=false
}
</script>
<template>
  <section class="desk-card">
    <div class="warehouse-between">
      <h2>{{t("表级血缘")}}</h2>
      <div class="warehouse-toolbar"><ElButton v-if="writable" plain @click="edit()">{{t("新增表依赖")}}</ElButton><ElButton :icon="FullScreen" @click="fit">{{t("适应画布")}}</ElButton></div>
    </div>
    <div ref="graph" class="warehouse-graph" :aria-label="t('数据血缘画布')" @pointerdown="down" @pointermove="move" @pointerup="drag=undefined" @pointercancel="drag=undefined">
      <div class="warehouse-world" :style="{width:geometry.width+'px',height:geometry.height+'px',transform:'translate('+offset.x+'px,'+offset.y+'px) scale('+zoom+')'}">
        <div v-for="(group,i) in groups" :key="group.layer" class="warehouse-lane" :style="{left:i*242+'px'}">{{group.layer}} {{layerNames[group.layer]}}</div>
        <canvas ref="canvas" :width="geometry.width" :height="geometry.height" aria-hidden="true"></canvas>
        <button v-for="[id,point] in geometry.nodes" :key="id" type="button" class="warehouse-node" :aria-pressed="chosen===id"
          :style="{left:point.x+'px',top:point.y+'px'}" @click="chosen=id;edgeKey=''">
          <span>{{allById.get(id)?.layer}}</span><strong>{{allById.get(id)?.name}}</strong>
        </button>
      </div>
    </div>
    <div class="warehouse-between warehouse-lineage-foot">
      <span class="desk-muted">{{plan.tables.length}} {{t("张模型表 ·")}} {{[...edges.values()].filter(e=>geometry.nodes.has(e.source)&&geometry.nodes.has(e.target)).length}} {{t("条模型连线")}}</span>
      <div class="warehouse-toolbar"><ElButton :icon="Minus" :aria-label="t('缩小')" @click="changeScale(.82)" /><span>{{Math.round(zoom*100)}}%</span><ElButton :icon="Plus" :aria-label="t('放大')" @click="changeScale(1.22)" /></div>
    </div>
  </section>
  <section v-if="selected" class="desk-card warehouse-lineage-detail">
    <div class="warehouse-between"><h2>{{selected.title||selected.name}}</h2><ElButton v-if="geometry.nodes.has(selected.id)" plain type="primary" @click="emit('model',selected.id)">{{t("定位到模型")}}</ElButton></div>
    <p class="desk-muted">{{selected.name}} · {{selected.grain||t("源表记录")}}</p>
    <div class="warehouse-toolbar">
      <button v-for="[key,edge] in selectedEdges" :key="key" class="desk-link" type="button" @click="edgeKey=key">{{allById.get(edge.source)?.name}} → {{allById.get(edge.target)?.name}}</button>
    </div>
    <div v-if="detail" class="warehouse-edge-detail">
      <p v-for="m in detail.mappings" :key="m.id">{{m.sources.filter(s=>s.tableId===detail?.source).map(s=>refName(all,s)).join('、')}} → {{refName(all,m.target)}} · {{t(m.rule)}}</p>
      <p v-for="d in detail.dependencies" :key="d.id">{{d.condition}}
        <button v-if="writable" type="button" class="desk-link" @click="edit(d)">{{t("编辑依赖")}}</button>
        <button v-if="writable" type="button" class="desk-link danger" @click="plan.dependencies=plan.dependencies.filter(item=>item.id!==d.id)">{{t("移除依赖")}}</button></p>
    </div>
  </section>
  <ElDialog append-to-body v-model="editing" :title="t('表依赖')" class="desk-dialog">
    <form v-if="dependency" id="warehouse-dependency" class="warehouse-form" @submit.prevent="save">
      <label>{{t("来源表")}}<select v-model="dependency.source" required><option value="">{{t("选择来源表")}}</option><option v-for="t in plan.tables" :key="t.id" :value="t.id">{{t.name}}</option></select></label>
      <label>{{t("目标表")}}<select v-model="dependency.target" required><option value="">{{t("选择目标表")}}</option><option v-for="t in plan.tables" :key="t.id" :value="t.id">{{t.name}}</option></select></label>
      <label>{{t("关联条件")}}<input v-model="dependency.condition" required /></label>
    </form>
    <template #footer><ElButton @click="editing=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="warehouse-dependency">{{t("应用依赖")}}</ElButton></template>
  </ElDialog>
</template>
