'use client';
import Link from 'next/link';
import {createContext, useContext, useEffect, useState} from 'react';
import {Theme} from '@astryxdesign/core/theme';
import {LinkProvider} from '@astryxdesign/core/Link';
import {themes} from '@/astryx-themes';
const ColorMode = createContext({dark:false, toggle:()=>{}});
export const useColorMode = () => useContext(ColorMode);
export function Providers({children}: {children: React.ReactNode}) {
  const [dark, setDark] = useState(false);
  useEffect(() => {try {setDark(localStorage.getItem('nito-color-mode') === 'dark');} catch {}}, []);
  function toggle() {setDark(value => {try {localStorage.setItem('nito-color-mode', value ? 'light' : 'dark');} catch {} return !value;});}
  return <ColorMode.Provider value={{dark,toggle}}><Theme theme={themes.nito} mode={dark ? 'dark' : 'light'}>
    <LinkProvider component={Link}>{children}</LinkProvider>
  </Theme></ColorMode.Provider>;
}
