'use client';

import {Stack, HStack} from '@astryxdesign/core/Stack';
import {useEffect, useMemo, useState} from 'react';
import {usePathname, useRouter} from 'next/navigation';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {CommandPalette} from '@astryxdesign/core/CommandPalette';
import {Icon} from '@astryxdesign/core/Icon';
import {Kbd} from '@astryxdesign/core/Kbd';
import {SideNav, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {TopNav, TopNavHeading, TopNavItem} from '@astryxdesign/core/TopNav';
import {createStaticSource} from '@astryxdesign/core/Typeahead';

export type NavPage = {slug: string; title: string; group: string; keywords: string[]};

export function Shell({pages, groups, children}: {pages: NavPage[]; groups: string[]; children: React.ReactNode}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const source = useMemo(
    () => createStaticSource(pages.map((p) => ({id: p.slug, label: p.title, auxiliaryData: {keywords: p.keywords, group: p.group}})), {
      keywords: (item) => (item.auxiliaryData?.keywords as string[] | undefined) ?? [],
    }),
    [pages],
  );

  const sideNav = (
    <SideNav>
      {groups.map((g) => (
        <SideNavSection key={g} title={g}>
          {pages.filter((p) => p.group === g).map((p) => (
            <SideNavItem key={p.slug} label={p.title} href={`/docs/${p.slug}`} isSelected={pathname.replace(/\/$/, '') === `/docs/${p.slug}`} />
          ))}
        </SideNavSection>
      ))}
    </SideNav>
  );

  return (
    <AppShell
      height="fill"
      variant="surface"
      sideNav={sideNav}
      topNav={
        <TopNav
          label="Site"
          heading={<TopNavHeading heading="Nito Zenin" headingHref="/" />}
          endContent={
            <HStack gap={2} vAlign="center">
              <Button variant="secondary" size="sm" icon={<Icon icon="search" />} label="Search" endContent={<Stack className="hide-sm"><Kbd keys="mod+k" /></Stack>} onClick={() => setOpen(true)} />
              <Stack className="hide-sm"><TopNavItem label="GitHub" href="https://github.com/akrist-rai/nito--zenin" target="_blank" rel="noopener noreferrer" /></Stack>
            </HStack>
          }
        />
      }
    >
      {children}
      <CommandPalette
        isOpen={open}
        onOpenChange={setOpen}
        searchSource={source}
        label="Search the docs"
        emptySearchText="No matching page"
        emptyBootstrapText="Type to search the docs"
        onValueChange={(id) => { setOpen(false); router.push(`/docs/${id}`); }}
      />
    </AppShell>
  );
}
