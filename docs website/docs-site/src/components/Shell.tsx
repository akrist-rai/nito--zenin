'use client';
import {Stack,HStack} from '@astryxdesign/core/Stack';
import {useEffect,useMemo,useState} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {CommandPalette} from '@astryxdesign/core/CommandPalette';
import {Kbd} from '@astryxdesign/core/Kbd';
import {Link} from '@astryxdesign/core/Link';
import {Text} from '@astryxdesign/core/Text';
import {SideNav,SideNavItem,SideNavSection} from '@astryxdesign/core/SideNav';
import {TopNav,TopNavItem} from '@astryxdesign/core/TopNav';
import {createStaticSource} from '@astryxdesign/core/Typeahead';
import {useColorMode} from '@/app/providers';
export type NavPage={slug:string;title:string;group:string;keywords:string[]};
export function Shell({pages,groups,children}:{pages:NavPage[];groups:string[];children:React.ReactNode}){
 const pathname=usePathname().replace(/\/$/,'')||'/';const router=useRouter();const[open,setOpen]=useState(false);const{dark,toggle}=useColorMode();
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setOpen(v=>!v);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 const source=useMemo(()=>createStaticSource(pages.map(p=>({id:p.slug,label:p.title,auxiliaryData:{keywords:p.keywords,group:p.group}})),{keywords:item=>(item.auxiliaryData?.keywords as string[]|undefined)??[]}),[pages]);
 const item=(p:NavPage)=><SideNavItem key={p.slug} label={p.title} href={`/docs/${p.slug}`} isSelected={pathname===`/docs/${p.slug}`} />;
 const nav=<SideNav footer={<Stack className="sidebar-footnote" gap={2}><Text type="supporting">Research release · v1.0</Text><Text type="supporting" color="secondary">Synthetic model. Open methodology.</Text></Stack>}>
   <SideNavSection title="Documentation"><SideNavItem label="Overview" href="/" isSelected={pathname==='/'} />{pages.filter(p=>p.group==='Get started').map(item)}</SideNavSection>
   {groups.filter(g=>!['Get started','Archive'].includes(g)).map(g=><SideNavSection key={g} title={g}>{pages.filter(p=>p.group===g).map(item)}</SideNavSection>)}
   <SideNavSection title="Earlier work"><SideNavItem label="Experiment archive" collapsible={{defaultIsCollapsed:!pages.some(p=>p.group==='Archive'&&pathname===`/docs/${p.slug}`)}}>{pages.filter(p=>p.group==='Archive').map(item)}</SideNavItem></SideNavSection>
 </SideNav>;
 return <AppShell height="auto" variant="surface" sideNav={nav} topNav={<TopNav label="Primary navigation"
 heading={<HStack gap={3}><svg viewBox="0 0 28 28" className="brand-symbol" aria-hidden="true"><path d="M3 24V4h5l12 20h5V4M3 14h22" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg><Link href="/" color="primary"><strong className="brand-name">nito zenin</strong></Link></HStack>}
 startContent={<Stack className="brand-divider hide-sm"><Text type="supporting" color="secondary">Documentation</Text></Stack>}
 centerContent={<HStack gap={4} className="desktop-nav"><TopNavItem label="Research" href="/docs/synthesis" /><TopNavItem label="Explorer" href="/docs/explorer" /><TopNavItem label="API" href="/docs/api" /></HStack>}
 endContent={<HStack gap={2}><Button label="Search" variant="ghost" onClick={()=>setOpen(true)} endContent={<Stack className="hide-sm"><Kbd keys="mod+k" /></Stack>} /><Button label={dark?'Light mode':'Dark mode'} variant="ghost" onClick={toggle} size="sm" /><Stack className="hide-sm"><Button label="GitHub ↗" variant="secondary" href="https://github.com/akrist-rai/nito--zenin" /></Stack></HStack>} />}>
 {children}
 <HStack as="footer" className="site-footer" hAlign="between" gap={4} wrap="wrap"><Stack gap={2}><Text weight="medium">nito zenin</Text><Text type="supporting" color="secondary">An independent traffic forecasting research project.</Text></Stack><HStack gap={5} wrap="wrap"><Link href="/docs/overview">About the project</Link><Link href="/docs/models">Model card</Link><Link href="https://github.com/akrist-rai/nito--zenin">Source ↗</Link></HStack></HStack>
 <CommandPalette isOpen={open} onOpenChange={setOpen} searchSource={source} label="Search documentation" emptySearchText="No matching page" emptyBootstrapText="Search guides, API reference, or research" onValueChange={id=>{setOpen(false);router.push(`/docs/${id}`);}} />
 </AppShell>;
}
