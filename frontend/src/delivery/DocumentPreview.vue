<script setup lang="ts">
import {t} from '../language'
import type {Content,Kind,Source} from './model'
defineProps<{title:string;kind:Kind;content:Content;references:Source[];metadata?:string}>()
</script>

<template>
  <article class="delivery-paper">
    <h2>{{title}}</h2>
    <p v-if="metadata" class="delivery-paper-meta">{{metadata}}</p>
    <template v-if="kind==='交接文档'">
      <h3>{{t("交付物清单")}}</h3>
      <div class="desk-table-wrap">
        <table><thead><tr><th>{{t("交付物")}}</th><th>{{t("用途")}}</th><th>{{t("引用来源")}}</th></tr></thead><tbody>
          <tr v-for="(row,i) in content.deliverables" :key="i"><td>{{row.name}}</td><td>{{row.purpose||t("待补充")}}</td><td>{{row.source||t("待补充")}}</td></tr>
        </tbody></table>
      </div>
      <h3>{{t("运行维护")}}</h3>
    </template>
    <table v-if="content.sections.length"><tbody>
      <tr v-for="(row,i) in content.sections" :key="i"><th scope="row">{{row.title}}</th><td>{{row.text||t("待补充")}}</td></tr>
    </tbody></table>
    <template v-if="kind==='验收单'">
      <h3>{{t("验收清单")}}</h3>
      <div class="desk-table-wrap"><table><thead><tr><th>{{t("验收项")}}</th><th>{{t("验收依据")}}</th><th>{{t("结果")}}</th></tr></thead><tbody>
        <tr v-for="row in content.acceptance" :key="row.id"><td>{{row.name}}</td><td>{{row.basis}}</td><td>{{t(row.result)}}</td></tr>
      </tbody></table></div>
      <h3>{{t("验收结论")}}</h3><p>{{t(content.conclusion)}}</p><p>{{content.opinion||t("验收意见待补充")}}</p>
    </template>
    <h3>{{t("来源版本")}}</h3>
    <ul v-if="references.length"><li v-for="source in references" :key="source.kind+source.id">{{source.label}}（{{source.version}}，ID {{source.id}}）</li></ul>
    <p v-else>{{t("待补充")}}</p>
  </article>
</template>
