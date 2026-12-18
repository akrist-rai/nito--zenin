'use client';

import {useEffect, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from './Icon';

export function CopyButton({label,getValue}:{label:string;getValue:()=>string}){
  const [feedback,setFeedback]=useState('');
  useEffect(()=>{
    if(!feedback)return;
    const handle=setTimeout(()=>setFeedback(''),2200);
    return ()=>clearTimeout(handle);
  },[feedback]);
  async function copy(){
    try{
      await navigator.clipboard.writeText(getValue());
      setFeedback('Copied');
    }catch{
      setFeedback('Copy failed');
    }
  }
  return <output aria-live="polite"><Button size="sm" label={feedback||label} variant="secondary"
    icon={<Icon name={feedback==='Copied'?'check':'copy'} size={15}/>} onClick={copy}/></output>;
}
