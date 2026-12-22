import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

export interface OpcaoComBusca {
  valor: string;
  rotulo: string;
}

interface Props {
  id?: string;
  opcoes: OpcaoComBusca[];
  valor: string;
  onChange: (valor: string) => void;
  placeholder: string;
  textoBusca?: string;
  textoVazio?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

/** Lista de seleção com campo de busca (listas longas: corretores, imobiliárias). */
export function SelectComBusca({ id, opcoes, valor, onChange, placeholder, textoBusca = 'Buscar...', textoVazio = 'Nada encontrado.', disabled, ...rest }: Props) {
  const [aberto, setAberto] = useState(false);
  const atual = opcoes.find((o) => o.valor === valor);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={aberto}
          aria-label={rest['aria-label']}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn('truncate', !atual && 'text-muted-foreground')}>{atual?.rotulo ?? placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command>
          <CommandInput placeholder={textoBusca} />
          <CommandList>
            <CommandEmpty>{textoVazio}</CommandEmpty>
            <CommandGroup>
              {opcoes.map((o) => (
                <CommandItem
                  key={o.valor}
                  value={`${o.rotulo} ${o.valor}`}
                  onSelect={() => {
                    onChange(o.valor);
                    setAberto(false);
                  }}
                >
                  <Check className={cn('mr-2 h-4 w-4', o.valor === valor ? 'opacity-100' : 'opacity-0')} />
                  {o.rotulo}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
