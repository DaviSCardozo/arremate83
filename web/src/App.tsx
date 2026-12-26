import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { listarArrematantes } from './api'
import type { Selecao } from './componentes'
import { useConsulta } from './ganchos'
import { ListaDeLotes } from './ListaDeLotes'
import { SalaDisputa } from './SalaDisputa'

const CHAVE = 'arremate83.arrematante'

// Armazenamento bloqueado pelo navegador lança até no acesso: a escolha vale só nesta visita.
function lerEscolhido() {
  try {
    return localStorage.getItem(CHAVE) ?? ''
  } catch {
    return ''
  }
}

function guardarEscolhido(id: string) {
  try {
    localStorage.setItem(CHAVE, id)
  } catch {
    // Sem onde guardar.
  }
}

export function App() {
  const { dados, erro } = useConsulta('arrematantes', listarArrematantes, true)
  const [escolhido, setEscolhido] = useState(lerEscolhido)
  const selecao: Selecao = {
    arrematantes: dados ?? [],
    arrematante: dados?.find((a) => String(a.id) === escolhido),
    escolher: (id) => {
      guardarEscolhido(id)
      setEscolhido(id)
    },
    falhou: erro != null,
  }

  return (
    <>
      <Routes>
        <Route path="/" element={<ListaDeLotes selecao={selecao} />} />
        <Route path="/lotes/:id" element={<SalaDisputa selecao={selecao} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="px-4 py-6 text-center text-sm text-text-muted">
        Projeto de teste técnico, com dados fictícios. As fotos são ilustrativas e não mostram os bens dos lotes.
      </footer>
    </>
  )
}
