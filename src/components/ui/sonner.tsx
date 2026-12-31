"use client"

import { useEffect, useRef, type FocusEvent } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { focoDeReserva, podeReceberDeVolta } from "../hooks/use-foco-emprestado"

/**
 * O Sonner devolve o foco a quem o tinha antes do aviso assim que ele sai do aviso ou a lista some, mesmo que a pessoa já
 * esteja digitando em outro campo. Por isso ele não vê o foco entrar nem sair, e a devolução daqui só acontece se o aviso
 * sumiu com o foco dentro.
 */
function useFocoDosAvisos() {
  const area = useRef<HTMLDivElement>(null)
  const emprestado = useRef<{ de: Element | null } | null>(null)
  useEffect(() => {
    const aoMudarOsAvisos = new MutationObserver(() => {
      if (!emprestado.current || area.current?.contains(document.activeElement)) return
      const { de } = emprestado.current
      emprestado.current = null
      if (document.activeElement !== document.body) return
      ;(podeReceberDeVolta(de) ? de : focoDeReserva())?.focus({ preventScroll: true })
    })
    aoMudarOsAvisos.observe(area.current!, { childList: true, subtree: true })
    return () => aoMudarOsAvisos.disconnect()
  }, [])
  return {
    ref: area,
    onFocusCapture: (evento: FocusEvent) => {
      evento.stopPropagation()
      emprestado.current ??= { de: evento.relatedTarget }
    },
    onBlurCapture: (evento: FocusEvent) => {
      evento.stopPropagation()
      if (evento.relatedTarget && !evento.currentTarget.contains(evento.relatedTarget)) emprestado.current = null
    },
  }
}

const Toaster = ({ ...props }: ToasterProps) => {
  const foco = useFocoDosAvisos()
  return (
    <div className="contents" {...foco}>
      <Sonner
        theme="light"
        className="toaster group"
        icons={{
          success: (
            <CircleCheckIcon className="size-4" />
          ),
          info: (
            <InfoIcon className="size-4" />
          ),
          warning: (
            <TriangleAlertIcon className="size-4" />
          ),
          error: (
            <OctagonXIcon className="size-4" />
          ),
          loading: (
            <Loader2Icon className="size-4 animate-spin" />
          ),
        }}
        style={
          {
            "--normal-bg": "var(--popover)",
            "--normal-text": "var(--popover-foreground)",
            "--normal-border": "var(--border)",
            "--border-radius": "var(--radius)",
          } as React.CSSProperties
        }
        toastOptions={{
          closeButtonAriaLabel: "Fechar o aviso",
          classNames: {
            toast: "cn-toast",
          },
        }}
        {...props}
      />
    </div>
  )
}

export { Toaster }
