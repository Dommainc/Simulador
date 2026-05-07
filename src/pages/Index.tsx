import { ProposalWizard } from '@/components/wizard/ProposalWizard';
import { FileText } from 'lucide-react';
import dommaLogo from '@/assets/simbolo-domma.png';

const Index = () => {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b bg-primary text-primary-foreground">
        <div className="container flex items-center justify-between h-16 px-4">
          <div className="flex items-center gap-3">
            <img 
              src={dommaLogo} 
              alt="Domma Incorporações Imobiliárias" 
              className="h-10 w-auto object-contain"
            />
            <div>
              <h1 className="text-lg font-semibold">Simulador de Pagamento</h1>
              <p className="text-xs text-primary-foreground/70">Intenção de Compra</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <FileText className="h-4 w-4" />
            <span>Nova Proposta</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-hidden">
        <ProposalWizard />
      </main>
    </div>
  );
};

export default Index;
