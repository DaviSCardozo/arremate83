import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { abrir, resposta, umLote } from './apoio-testes'
import { Imagem } from './componentes'

const foto = (raiz: ParentNode) => raiz.querySelector('figure img')!

test('sem foto ou com falha mostra o desenho, e o lote seguinte não herda a falha', () => {
  const { container, rerender } = render(<Imagem lote={umLote({ imagem: 'hatch-prata.webp' })} />)
  expect(foto(container).getAttribute('src')).toBe('/lotes/hatch-prata.webp')
  expect(screen.getByText('Imagem meramente ilustrativa')).toBeTruthy()

  fireEvent.error(foto(container))
  const desenho = foto(container).getAttribute('src')
  expect(desenho).not.toContain('hatch-prata.webp')
  expect(screen.getByText('Imagem ilustrativa')).toBeTruthy()
  // O desenho falhando também não volta a tentar a foto.
  fireEvent.error(foto(container))
  expect(foto(container).getAttribute('src')).toBe(desenho)

  rerender(<Imagem lote={umLote({ imagem: 'sedan-preto.webp' })} />)
  expect(foto(container).getAttribute('src')).toBe('/lotes/sedan-preto.webp')

  rerender(<Imagem lote={umLote()} />)
  expect(foto(container).getAttribute('src')).toBe(desenho)
})

test.each(['/', '/lotes/7'])('mostra a foto do lote em %s', async (rota) => {
  const lote = umLote({ imagem: 'furgao-branco.webp' })
  abrir(rota, (url) =>
    resposta(url.pathname.endsWith('/lances') ? [] : url.pathname === '/api/lotes' ? [lote] : lote),
  )
  await screen.findAllByText(lote.titulo)
  expect(screen.getByRole('contentinfo').textContent).toBe(
    'Projeto de teste técnico, com dados fictícios. As fotos são ilustrativas e não mostram os bens dos lotes.',
  )
  const imagens = [...document.querySelectorAll('figure img')]
  // Na lista, o lote aparece no destaque e no cartão.
  expect(imagens.map((i) => i.getAttribute('src'))).toEqual(Array(rota === '/' ? 2 : 1).fill('/lotes/furgao-branco.webp'))
})
