"use client";

import { startTransition, type ComponentProps } from "react";

/**
 * Formulário ligado a uma ação de useActionState que NÃO limpa os campos depois do envio.
 * (Com <form action>, o React 19 reseta o formulário a cada envio, e quem errou um campo
 * perderia tudo o que digitou.)
 */
export function ActionForm({ action, ...props }: Omit<ComponentProps<"form">, "action" | "onSubmit"> & { action: (data: FormData) => void }) {
  return (
    <form
      {...props}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    />
  );
}
