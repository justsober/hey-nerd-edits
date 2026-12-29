import {useSyncExternalStore} from 'react'
import type {Library,OpeningSet,Partner,RecordItem} from './library'

// Keep edits in this window only, even while their sidebar page is unmounted.
function form<T>(){
  let current:T|undefined
  const listeners=new Set<()=>void>()
  function write(value:T|undefined){
    current=value
    listeners.forEach(notify=>notify())
  }
  return {
    read:()=>current,
    subscribe(notify:()=>void){listeners.add(notify);return ()=>{listeners.delete(notify)}},
    write,
    // An older save can finish after the user has started typing again.
    clear(saved:T|undefined){if(current===saved)write(undefined)}
  }
}
export const drafts={
  Hooks:form<string>(),
  Results:form<RecordItem>(),
  Accounts:form<Library['accounts'][number]>(),
  Partners:form<Partner>(),
  Trials:form<OpeningSet>()
}
export function pendingDraft(closing:boolean){
  if(drafts.Trials.read()!==undefined)return 'Trials'
  if(closing)return (['Hooks','Results','Accounts','Partners'] as const).find(key=>drafts[key].read()!==undefined)
}
export function useDraft<T>(draft:ReturnType<typeof form<T>>,fallback:T){
  const value=useSyncExternalStore(draft.subscribe,draft.read)
  return [value??fallback,draft.write,()=>draft.clear(value),value!==undefined] as const
}
