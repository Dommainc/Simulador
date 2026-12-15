import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  aberto: boolean;
  titulo: string;
  url: string | null;
  onClose: () => void;
}

/** PDF da intenção aberto dentro da tela: quem consulta vê sem baixar o arquivo. */
export function VisualizarPdfDialog({ aberto, titulo, url, onClose }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92vh] max-w-5xl flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
        </DialogHeader>
        {url && (
          <iframe src={url} title={titulo} className="min-h-0 w-full flex-1 rounded-md border border-[#d6e3f5]" />
        )}
      </DialogContent>
    </Dialog>
  );
}
