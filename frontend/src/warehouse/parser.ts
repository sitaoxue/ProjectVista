import {newId, type Field, type Table} from './types.ts'

const idPattern = String.raw`(?:` + '`(?:[^`]|``)+`' + String.raw`|"(?:""|[^"])+"|[\p{L}_$][\p{L}\p{N}_$]*)`
const tableHead=new RegExp(String.raw`^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(${idPattern})(?:\s*\.\s*(${idPattern}))?\s*\(`,'iu')
const columnHead=new RegExp(String.raw`^(${idPattern})\s+([a-z]+(?:\s+(?:PRECISION|VARYING))?(?:\s*\([^)]*\))?(?:\s+UNSIGNED)?)`,'iu')
const identifier=(input:string)=>/^[`"]/.test(input)?input.slice(1,-1).replaceAll(input[0]+input[0],input[0]):input
const literal=String.raw`'(?:''|\\.|[^'])*'|"(?:""|\\.|[^"])*"`
const commentExpr=new RegExp(String.raw`\bCOMMENT\s*(?:=\s*)?(${literal})`,'i')
const defaultExpr=new RegExp(String.raw`\bDEFAULT\s+(${literal}|\([^)]*\)|[^\s,]+(?:\(\d*\))?)`,'i')
const decoded=(input:string)=>identifier(input[0]==="'"?'"'+input.slice(1,-1).replaceAll("''","'")+'"':input).replace(/\\(['"\\])/g,'$1')

function splitSql(text:string, delimiter:string) {
  const pieces:string[]=[]
  let buffer='', quote='', depth=0
  for(let index=0;index<text.length;index++) {
    const char=text[index], next=text[index+1]
    if(quote) {
      buffer+=char
      if(char==='\\' && quote!=='`' && next) buffer+=text[++index]
      else if(char===quote && next===quote) buffer+=text[++index]
      else if(char===quote) quote=''
    } else if(char==="'" || char==='"' || char==='`') {
      quote=char; buffer+=char
    } else if((char==='-' && next==='-') || char==='#') {
      const end=text.indexOf('\n',index)
      index=end===-1?text.length:end
      buffer+=' '
    } else if(char==='/' && next==='*') {
      const end=text.indexOf('*/',index+2)
      if(end===-1) throw Error('块注释未闭合。')
      index=end+1; buffer+=' '
    } else {
      if(char==='(') depth++
      if(char===')') depth--
      if(char===delimiter && depth===0) { if(buffer.trim()) pieces.push(buffer.trim()); buffer='' }
      else buffer+=char
    }
  }
  if(quote || depth!==0) throw Error('引号或括号未闭合。')
  if(buffer.trim()) pieces.push(buffer.trim())
  return pieces
}

export function parseDDL(raw:string, previous:Table[]=[]):Table[] {
  if(!raw.trim()) return []
  let statements:string[]
  try { statements=splitSql(raw.replace(/^\uFEFF/,''),';') }
  catch(error) { throw Error('DDL 无法分段（'+raw.trim().slice(0,80)+'）：'+(error as Error).message) }
  const names=new Set<string>()
  return statements.map((statement,index)=>{
    const head=statement.match(tableHead)
    if(!head) throw Error('第 '+(index+1)+' 条语句不是可识别的 CREATE TABLE：'+statement.slice(0,72))
    const name=identifier(head[2]||head[1]), schema=head[2]?identifier(head[1]):''
    const qualified=(schema+'.'+name).toLowerCase()
    if(names.has(qualified)) throw Error('重复定义源表 '+name+'。')
    names.add(qualified)
    const old=previous.find(item=>(item.schema+'.'+item.name).toLowerCase()===qualified)
    // Locate the closing table parenthesis while ignoring quoted values.
    const tails=statement.slice(head[0].length).match(/(?:'(?:''|\\.|[^'])*'|"(?:""|\\.|[^"])*"|`(?:``|[^`])*`|[()]|[^'"`()]+)/gs)??[]
    let depth=1, end=head[0].length
    for(const token of tails) {
      if(token==='(') depth++
      if(token===')' && --depth===0) break
      end+=token.length
    }
    if(depth) throw Error('表 '+name+' 缺少字段定义的右括号。')
    const fields:Field[]=[], definitions:string[]=[], keyNames:string[]=[]
    const chunks=splitSql(statement.slice(head[0].length,end),',')
    for(const part of chunks) {
      if(/^(?:(?:CONSTRAINT\s+\S+\s+)?(?:PRIMARY|FOREIGN|UNIQUE|CHECK)|KEY|INDEX|FULLTEXT|SPATIAL)\b/i.test(part)) {
        definitions.push(part)
        const primary=part.match(/\bPRIMARY\s+KEY\s*\(([^)]*)\)/i)
        if(primary) keyNames.push(...primary[1].split(',').map(key=>identifier(key.trim().replace(/\s+(?:ASC|DESC)$/i,''))))
        continue
      }
      const column=part.match(columnHead)
      if(!column) throw Error('表 '+name+' 无法解析字段：'+part.slice(0,85))
      const field=identifier(column[1])
      if(fields.some(item=>item.name.toLowerCase()===field.toLowerCase())) throw Error('表 '+name+' 重复定义字段 '+field+'。')
      const suffix=part.slice(column[0].length)
      const properties=suffix.replace(new RegExp(literal,'g'),'')
      const primary=/\bPRIMARY\s+KEY\b/i.test(properties)
      if(primary) {keyNames.push(field);definitions.push('PRIMARY KEY ('+field+')')}
      fields.push({id:old?.fields.find(item=>item.name.toLowerCase()===field.toLowerCase())?.id??newId(),name:field,
        type:column[2].trim().toUpperCase().replace(/\s*\(\s*/,'('),nullable:!primary&&!/\bNOT\s+NULL\b/i.test(properties),
        defaultValue:suffix.match(defaultExpr)?.[1]??'',comment:decoded(suffix.match(commentExpr)?.[1]??'')})
    }
    if(!fields.length || chunks.at(-1)?.endsWith(',')) throw Error('表 '+name+' 没有有效字段。')
    if(/,\s*$/.test(statement.slice(head[0].length,end))) throw Error('表 '+name+' 最后一项后多了逗号。')
    const options=statement.slice(end+1)
    const externalKey=options.match(/\b(PRIMARY|DUPLICATE|UNIQUE|AGGREGATE)\s+KEY\s*\(([^)]*)\)/i)
    if(externalKey) {definitions.push(externalKey[0]);keyNames.push(...externalKey[2].split(',').map(item=>identifier(item.trim())))}
    const keys=keyNames.map(key=>fields.find(item=>item.name.toLowerCase()===key.toLowerCase())?.id)
    if(keys.some(key=>!key)) throw Error('表 '+name+' 的键引用了不存在的字段。')
    return {id:old?.id??newId(), name, schema, title:decoded(options.match(commentExpr)?.[1]??''),layer:'ODS',grain:'',
      fields,keys:[...new Set(keys.filter((key):key is string=>!!key))],keyKind:externalKey?.[1].toUpperCase()==='DUPLICATE'?'DUPLICATE':'PRIMARY',
      distribution:'',definitions}
  })
}
