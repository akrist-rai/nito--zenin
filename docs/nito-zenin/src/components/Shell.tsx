'use client';

import {useEffect, useMemo, useState} from 'react';
import {usePathname, useRouter} from 'next/navigation';
import Link from 'next/link';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Stack, HStack} from '@astryxdesign/core/Stack';
import {TopNav, TopNavItem} from '@astryxdesign/core/TopNav';
import {SideNav, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {Kbd} from '@astryxdesign/core/Kbd';
import {Button} from '@astryxdesign/core/Button';
import {IconButton} from '@astryxdesign/core/IconButton';
import {CommandPalette} from '@astryxdesign/core/CommandPalette';
import {createStaticSource} from '@astryxdesign/core/Typeahead';
import {useColorMode} from '@/app/providers';
import {Wordmark} from './Wordmark';
import {Icon, type IconName} from './Icon';

export type NavPage = {slug:string; title:string; group:string; keywords:string[]};
const tabs = [['/','Guide'],['/docs/explorer','Traffic map'],['/docs/errors','Help']];
const icons:Record<string, IconName> = {
  'trip-planner':'map', routes:'arrow', explorer:'map', signals:'alert',
  forecasts:'chart', privacy:'download', errors:'info',
};

export function Shell({pages, groups, children}:{pages:NavPage[]; groups:string[]; children:React.ReactNode}){
  const pathname = usePathname().replace(/\/$/,'') || '/';
  const router = useRouter();
  const [open,setOpen] = useState(false), [menu,setMenu] = useState(false);
  const {dark,toggle} = useColorMode();
  const close = ()=>setMenu(false);
  function search(){close();setOpen(true)}
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector('[role=dialog]')&&!open)return;
      const typing=e.target instanceof HTMLElement && (e.target.isContentEditable || !!e.target.closest('input,textarea,select,[role="combobox"]'));
      if ((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k' || (e.key==='/'&&!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey)){
        e.preventDefault(); setOpen(v=>!v); setMenu(false);
      }
      if(e.key==='Escape')setMenu(false);
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[open]);
  useEffect(()=>setMenu(false),[pathname]);
  const source=useMemo(()=>createStaticSource([
    {slug:'home',title:'Documentation overview',keywords:['home','start','introduction'],group:'Getting started'},
    ...pages,
  ].map(p=>({id:p.slug,label:p.title,auxiliaryData:{keywords:p.keywords,group:p.group}})),
  {keywords:item=>(item.auxiliaryData?.keywords as string[]|undefined)??[]}),[pages]);
  const current=pages.find(p=>pathname==='/docs/'+p.slug);
  const home=pathname==='/';
  const selected=current ? groups.indexOf(current.group) : 0;
  const brand=<Link href="/" className="brand" onClick={close} aria-label="Nito Zenin home">
    <Wordmark/>
  </Link>;
  const nav=tabs.map(([href,label],i)=><TopNavItem key={href} label={label} href={href} isSelected={selected===i} onClick={close}/>);
  const docs=<SideNav>
    {groups.map(group=>{
      const links=pages.filter(p=>p.group===group).map(p=><SideNavItem key={p.slug} size="sm" label={p.title}
        href={'/docs/'+p.slug} isSelected={p.slug===current?.slug} onClick={close}
        icon={<Icon name={icons[p.slug] || 'file'} size={16}/>}/>);
      return <SideNavSection key={group} title={group}>
        {group===groups[0]&&<SideNavItem label="Overview" size="sm" icon={<Icon name="home" size={16}/>} href="/" isSelected={pathname==='/'} onClick={close}/>}
        {links}
      </SideNavSection>;
    })}
  </SideNav>;
  const tools=<HStack className="tools" gap={2} vAlign="center">
    <HStack className="search-wide">
      <Button label="Search docs" variant="ghost" icon={<Icon name="search" size={17}/>} endContent={<Kbd keys="mod+k" />} onClick={search}/>
    </HStack>
    <HStack className="search-small"><IconButton label="Search docs" icon={<Icon name="search" size={19}/>} variant="ghost" onClick={search}/></HStack>
    <IconButton size="sm" label={dark?'Light mode':'Dark mode'} icon={<Icon name={dark?'sun':'moon'} size={19}/>} variant="ghost" onClick={toggle}/>
  </HStack>;
  return <Stack className={'app-frame'+(dark?' night':'')}>
    <AppShell height="auto" variant="surface" contentPadding={0}
      mobileNav={{breakpoint:'lg',isOpen:menu,onOpenChange:setMenu}}
      topNav={<TopNav label="Primary" heading={brand} startContent={nav} endContent={tools}/>}
      sideNav={docs}>
      <Stack className={home?'overview-wrap':'article-wrap'}>
        {children}
      </Stack>
    </AppShell>
    <CommandPalette isOpen={open} onOpenChange={setOpen} searchSource={source} label="Search documentation"
      emptySearchText="No matching page" emptyBootstrapText="Search documentation"
      onValueChange={id=>{setOpen(false);router.push(id==='home'?'/':'/docs/'+id)}}/>
  </Stack>
}
