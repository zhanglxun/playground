import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app/App'
// 图鉴的两份样式跟着组件写，但组件随乐园动态加载；在这里先引一次，层叠顺序才固定在 global 之前。
import './ui/FishBook.css'
import './ui/ThemeBook.css'
import './styles/global.css'
import './styles/login.css'
import './styles/theme-workbench.css'
import './styles/home.css'

const rootElement = document.querySelector<HTMLDivElement>('#root')

if (!rootElement) {
  throw new Error('找不到应用挂载节点 #root')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
