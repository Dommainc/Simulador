export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      cv_andamento_config: {
        Row: {
          atualizado_em: string
          id: boolean
          ref_precadastros: string | null
          ref_reservas: string | null
          sincronizado_em: string | null
          situacoes_conhecidas: Json
          situacoes_venda: number[]
          ultimo_erro: string | null
        }
        Insert: {
          atualizado_em?: string
          id?: boolean
          ref_precadastros?: string | null
          ref_reservas?: string | null
          sincronizado_em?: string | null
          situacoes_conhecidas?: Json
          situacoes_venda?: number[]
          ultimo_erro?: string | null
        }
        Update: {
          atualizado_em?: string
          id?: boolean
          ref_precadastros?: string | null
          ref_reservas?: string | null
          sincronizado_em?: string | null
          situacoes_conhecidas?: Json
          situacoes_venda?: number[]
          ultimo_erro?: string | null
        }
        Relationships: []
      }
      campaigns: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          bonus_description: string | null
          bonus_value: number | null
          created_at: string
          discount_type: string | null
          discount_value: number | null
          id: string
          name: string
          proposal_id: string
          special_conditions: string | null
          status: Database["public"]["Enums"]["campaign_status"]
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          bonus_description?: string | null
          bonus_value?: number | null
          created_at?: string
          discount_type?: string | null
          discount_value?: number | null
          id?: string
          name: string
          proposal_id: string
          special_conditions?: string | null
          status?: Database["public"]["Enums"]["campaign_status"]
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          bonus_description?: string | null
          bonus_value?: number | null
          created_at?: string
          discount_type?: string | null
          discount_value?: number | null
          id?: string
          name?: string
          proposal_id?: string
          special_conditions?: string | null
          status?: Database["public"]["Enums"]["campaign_status"]
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      cca_companies: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          address: string | null
          birth_date: string | null
          cep: string | null
          cpf: string
          created_at: string
          created_by: string | null
          email: string | null
          estado_civil: string | null
          family_composition: string | null
          full_name: string
          id: string
          monthly_income: number
          notes: string | null
          phone: string | null
          rg: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          birth_date?: string | null
          cep?: string | null
          cpf: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          estado_civil?: string | null
          family_composition?: string | null
          full_name: string
          id?: string
          monthly_income?: number
          notes?: string | null
          phone?: string | null
          rg?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          birth_date?: string | null
          cep?: string | null
          cpf?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          estado_civil?: string | null
          family_composition?: string | null
          full_name?: string
          id?: string
          monthly_income?: number
          notes?: string | null
          phone?: string | null
          rg?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      corretores: {
        Row: {
          created_at: string
          creci: string | null
          email: string | null
          id: string
          imobiliaria_id: string | null
          name: string
          phone: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          creci?: string | null
          email?: string | null
          id?: string
          imobiliaria_id?: string | null
          name: string
          phone?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          creci?: string | null
          email?: string | null
          id?: string
          imobiliaria_id?: string | null
          name?: string
          phone?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "corretores_imobiliaria_id_fkey"
            columns: ["imobiliaria_id"]
            isOneToOne: false
            referencedRelation: "imobiliarias"
            referencedColumns: ["id"]
          },
        ]
      }
      cvcrm_bloqueios_sugeridos: {
        Row: {
          decidido_em: string | null
          decidido_por: string | null
          detectado_em: string
          id: string
          motivo: string
          situacao: string
          user_id: string
        }
        Insert: {
          decidido_em?: string | null
          decidido_por?: string | null
          detectado_em?: string
          id?: string
          motivo: string
          situacao?: string
          user_id: string
        }
        Update: {
          decidido_em?: string | null
          decidido_por?: string | null
          detectado_em?: string
          id?: string
          motivo?: string
          situacao?: string
          user_id?: string
        }
        Relationships: []
      }
      cvcrm_gerentes_detectados: {
        Row: {
          atualizado_em: string
          detectado_em: string
          email: string | null
          id: string
          idtime: string
          idusuario: string
          nome: string
          situacao: string
          time_nome: string | null
          user_id: string | null
        }
        Insert: {
          atualizado_em?: string
          detectado_em?: string
          email?: string | null
          id?: string
          idtime: string
          idusuario: string
          nome: string
          situacao?: string
          time_nome?: string | null
          user_id?: string | null
        }
        Update: {
          atualizado_em?: string
          detectado_em?: string
          email?: string | null
          id?: string
          idtime?: string
          idusuario?: string
          nome?: string
          situacao?: string
          time_nome?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      cvcrm_sync_execucoes: {
        Row: {
          bloqueios_sugeridos: number | null
          busca_completa: boolean | null
          concluida_em: string | null
          contas_criadas: number | null
          corretores_no_cvcrm: number | null
          detalhe: Json | null
          falhas: number | null
          id: string
          iniciada_em: string
          origem: string
          sucesso: boolean | null
          vinculos_atualizados: number | null
        }
        Insert: {
          bloqueios_sugeridos?: number | null
          busca_completa?: boolean | null
          concluida_em?: string | null
          contas_criadas?: number | null
          corretores_no_cvcrm?: number | null
          detalhe?: Json | null
          falhas?: number | null
          id?: string
          iniciada_em?: string
          origem?: string
          sucesso?: boolean | null
          vinculos_atualizados?: number | null
        }
        Update: {
          bloqueios_sugeridos?: number | null
          busca_completa?: boolean | null
          concluida_em?: string | null
          contas_criadas?: number | null
          corretores_no_cvcrm?: number | null
          detalhe?: Json | null
          falhas?: number | null
          id?: string
          iniciada_em?: string
          origem?: string
          sucesso?: boolean | null
          vinculos_atualizados?: number | null
        }
        Relationships: []
      }
      empreendimentos: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          id: string
          name: string
          max_parcelas_entrada: number | null
          pix_banco: string | null
          pix_cnpj: string | null
          spe_nome: string | null
          start_date: string | null
          state: string | null
          zip_code: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          max_parcelas_entrada?: number | null
          name: string
          pix_banco?: string | null
          pix_cnpj?: string | null
          spe_nome?: string | null
          start_date?: string | null
          state?: string | null
          zip_code?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          max_parcelas_entrada?: number | null
          name?: string
          pix_banco?: string | null
          pix_cnpj?: string | null
          spe_nome?: string | null
          start_date?: string | null
          state?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      empreendimentos_mapa: {
        Row: {
          ativo: boolean
          cidade: string | null
          created_at: string
          estado: string | null
          id: string
          id_empreendimento: string
          nome: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cidade?: string | null
          created_at?: string
          estado?: string | null
          id?: string
          id_empreendimento: string
          nome: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cidade?: string | null
          created_at?: string
          estado?: string | null
          id?: string
          id_empreendimento?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      evolucao_obra: {
        Row: {
          created_at: string
          empreendimento_id: string
          id: string
          month_index: number
          percentage: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          empreendimento_id: string
          id?: string
          month_index: number
          percentage?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          empreendimento_id?: string
          id?: string
          month_index?: number
          percentage?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "evolucao_obra_empreendimento_id_fkey"
            columns: ["empreendimento_id"]
            isOneToOne: false
            referencedRelation: "empreendimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      imobiliarias: {
        Row: {
          address: string | null
          cnpj: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          phone: string | null
        }
        Insert: {
          address?: string | null
          cnpj?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          phone?: string | null
        }
        Update: {
          address?: string | null
          cnpj?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
        }
        Relationships: []
      }
      perfil_permissoes: {
        Row: {
          perfil_id: string
          permissao: string
        }
        Insert: {
          perfil_id: string
          permissao: string
        }
        Update: {
          perfil_id?: string
          permissao?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_permissoes_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis_acesso"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perfil_permissoes_permissao_fkey"
            columns: ["permissao"]
            isOneToOne: false
            referencedRelation: "permissoes"
            referencedColumns: ["chave"]
          },
        ]
      }
      perfis_acesso: {
        Row: {
          created_at: string
          descricao: string | null
          do_sistema: boolean
          id: string
          nome: string
          permissoes_fixas: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          descricao?: string | null
          do_sistema?: boolean
          id?: string
          nome: string
          permissoes_fixas?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          descricao?: string | null
          do_sistema?: boolean
          id?: string
          nome?: string
          permissoes_fixas?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      permissoes: {
        Row: {
          chave: string
          descricao: string
          grupo: string
          ordem: number
          rotulo: string
        }
        Insert: {
          chave: string
          descricao: string
          grupo: string
          ordem?: number
          rotulo: string
        }
        Update: {
          chave?: string
          descricao?: string
          grupo?: string
          ordem?: number
          rotulo?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          cvcrm_corretor_id: string | null
          cvcrm_idtime: string | null
          cvcrm_sincronizado_em: string | null
          cvcrm_time_nome: string | null
          email: string
          full_name: string
          id: string
          is_aprovador: boolean
          recebe_aviso_aprovacao: boolean
          is_blocked: boolean
          phone: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          cvcrm_corretor_id?: string | null
          cvcrm_idtime?: string | null
          cvcrm_sincronizado_em?: string | null
          cvcrm_time_nome?: string | null
          email: string
          full_name: string
          id?: string
          is_aprovador?: boolean
          recebe_aviso_aprovacao?: boolean
          is_blocked?: boolean
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          cvcrm_corretor_id?: string | null
          cvcrm_idtime?: string | null
          cvcrm_sincronizado_em?: string | null
          cvcrm_time_nome?: string | null
          email?: string
          full_name?: string
          id?: string
          is_aprovador?: boolean
          recebe_aviso_aprovacao?: boolean
          is_blocked?: boolean
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      proposal_clients: {
        Row: {
          client_id: string
          created_at: string
          id: string
          is_main_proponent: boolean | null
          proposal_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          is_main_proponent?: boolean | null
          proposal_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          is_main_proponent?: boolean | null
          proposal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_clients_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_history: {
        Row: {
          changed_by: string | null
          changes: Json | null
          created_at: string
          id: string
          proposal_id: string
        }
        Insert: {
          changed_by?: string | null
          changes?: Json | null
          created_at?: string
          id?: string
          proposal_id: string
        }
        Update: {
          changed_by?: string | null
          changes?: Json | null
          created_at?: string
          id?: string
          proposal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_history_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      proposals: {
        Row: {
          amortization_system: string | null
          apply_annual_adjustment: boolean | null
          appraisal_value: number | null
          approved_value: number | null
          bank: string | null
          cca_company_id: string | null
          construction_months: number | null
          construction_phases: Json | null
          construction_rate: number | null
          coordinator_name: string | null
          corretor_id: string | null
          created_at: string
          created_by: string | null
          empreendimento_id: string | null
          entry_bands: Json | null
          entry_term_months: number | null
          entry_value: number | null
          fgts: number | null
          financed_value: number | null
          first_installment: number | null
          habite_se_date: string | null
          id: string
          imobiliaria_id: string | null
          manager_name: string | null
          notes: string | null
          pdf_url: string | null
          property_block: string | null
          property_unit: string | null
          sale_value: number | null
          simulation_start_date: string | null
          status: Database["public"]["Enums"]["proposal_status"]
          subsidy: number | null
          updated_at: string
          version: number | null
        }
        Insert: {
          amortization_system?: string | null
          apply_annual_adjustment?: boolean | null
          appraisal_value?: number | null
          approved_value?: number | null
          bank?: string | null
          cca_company_id?: string | null
          construction_months?: number | null
          construction_phases?: Json | null
          construction_rate?: number | null
          coordinator_name?: string | null
          corretor_id?: string | null
          created_at?: string
          created_by?: string | null
          empreendimento_id?: string | null
          entry_bands?: Json | null
          entry_term_months?: number | null
          entry_value?: number | null
          fgts?: number | null
          financed_value?: number | null
          first_installment?: number | null
          habite_se_date?: string | null
          id?: string
          imobiliaria_id?: string | null
          manager_name?: string | null
          notes?: string | null
          pdf_url?: string | null
          property_block?: string | null
          property_unit?: string | null
          sale_value?: number | null
          simulation_start_date?: string | null
          status?: Database["public"]["Enums"]["proposal_status"]
          subsidy?: number | null
          updated_at?: string
          version?: number | null
        }
        Update: {
          amortization_system?: string | null
          apply_annual_adjustment?: boolean | null
          appraisal_value?: number | null
          approved_value?: number | null
          bank?: string | null
          cca_company_id?: string | null
          construction_months?: number | null
          construction_phases?: Json | null
          construction_rate?: number | null
          coordinator_name?: string | null
          corretor_id?: string | null
          created_at?: string
          created_by?: string | null
          empreendimento_id?: string | null
          entry_bands?: Json | null
          entry_term_months?: number | null
          entry_value?: number | null
          fgts?: number | null
          financed_value?: number | null
          first_installment?: number | null
          habite_se_date?: string | null
          id?: string
          imobiliaria_id?: string | null
          manager_name?: string | null
          notes?: string | null
          pdf_url?: string | null
          property_block?: string | null
          property_unit?: string | null
          sale_value?: number | null
          simulation_start_date?: string | null
          status?: Database["public"]["Enums"]["proposal_status"]
          subsidy?: number | null
          updated_at?: string
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "proposals_cca_company_id_fkey"
            columns: ["cca_company_id"]
            isOneToOne: false
            referencedRelation: "cca_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_corretor_id_fkey"
            columns: ["corretor_id"]
            isOneToOne: false
            referencedRelation: "corretores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_empreendimento_id_fkey"
            columns: ["empreendimento_id"]
            isOneToOne: false
            referencedRelation: "empreendimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_imobiliaria_id_fkey"
            columns: ["imobiliaria_id"]
            isOneToOne: false
            referencedRelation: "imobiliarias"
            referencedColumns: ["id"]
          },
        ]
      }
      simulacao_alteracoes: {
        Row: {
          antes: Json
          criado_em: string
          depois: Json
          historico_id: string
          id: string
          simulacao_id: string
        }
        Insert: {
          antes: Json
          criado_em?: string
          depois: Json
          historico_id: string
          id?: string
          simulacao_id: string
        }
        Update: {
          antes?: Json
          criado_em?: string
          depois?: Json
          historico_id?: string
          id?: string
          simulacao_id?: string
        }
        Relationships: []
      }
      simulacao_historico: {
        Row: {
          cliente_nome: string | null
          criado_em: string
          empreendimento: string | null
          evento: string
          id: string
          motivo: string | null
          simulacao_id: string
          usuario_id: string | null
          usuario_nome: string | null
        }
        Insert: {
          cliente_nome?: string | null
          criado_em?: string
          empreendimento?: string | null
          evento: string
          id?: string
          motivo?: string | null
          simulacao_id: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          cliente_nome?: string | null
          criado_em?: string
          empreendimento?: string | null
          evento?: string
          id?: string
          motivo?: string | null
          simulacao_id?: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      simulacoes: {
        Row: {
          cancelado_por: string | null
          cancelado_em: string | null
          motivo_cancelamento: string | null
          aprovado_em: string | null
          aprovado_por: string | null
          cliente_nome: string
          corretor_user_id: string | null
          cv_consultado_em: string | null
          cv_etapa: string | null
          cv_etapa_em: string | null
          cv_idreserva: number | null
          cv_vendido_em: string | null
          created_at: string
          dados_completos: Json | null
          empreendimento: string | null
          id: string
          motivo_rejeicao: string | null
          pro_soluto_final: number | null
          status: string
          user_id: string
          valor_venda: number | null
        }
        Insert: {
          cancelado_por?: string | null
          cancelado_em?: string | null
          motivo_cancelamento?: string | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          cliente_nome: string
          corretor_user_id?: string | null
          cv_consultado_em?: string | null
          cv_etapa?: string | null
          cv_etapa_em?: string | null
          cv_idreserva?: number | null
          cv_vendido_em?: string | null
          created_at?: string
          dados_completos?: Json | null
          empreendimento?: string | null
          id?: string
          motivo_rejeicao?: string | null
          pro_soluto_final?: number | null
          status?: string
          user_id: string
          valor_venda?: number | null
        }
        Update: {
          cancelado_por?: string | null
          cancelado_em?: string | null
          motivo_cancelamento?: string | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          cliente_nome?: string
          corretor_user_id?: string | null
          cv_consultado_em?: string | null
          cv_etapa?: string | null
          cv_etapa_em?: string | null
          cv_idreserva?: number | null
          cv_vendido_em?: string | null
          created_at?: string
          dados_completos?: Json | null
          empreendimento?: string | null
          id?: string
          motivo_rejeicao?: string | null
          pro_soluto_final?: number | null
          status?: string
          user_id?: string
          valor_venda?: number | null
        }
        Relationships: []
      }
      system_settings: {
        Row: {
          created_at: string
          default_construction_rate: number
          default_entry_bands: Json
          default_pdf_text: string | null
          default_phases: Json
          id: string
          max_income_commitment: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_construction_rate?: number
          default_entry_bands?: Json
          default_pdf_text?: string | null
          default_phases?: Json
          id?: string
          max_income_commitment?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_construction_rate?: number
          default_entry_bands?: Json
          default_pdf_text?: string | null
          default_phases?: Json
          id?: string
          max_income_commitment?: number
          updated_at?: string
        }
        Relationships: []
      }
      team_members: {
        Row: {
          created_at: string | null
          id: string
          role: string
          team_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: string
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          nome: string
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          nome: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          nome?: string
        }
        Relationships: []
      }
      unidade_valores: {
        Row: {
          area_privativa: number | null
          area_total: number | null
          bloco: string
          id: string
          id_empreendimento: string
          tipo: string | null
          unidade: string
          vagas: number | null
          valor_avaliacao: number | null
          valor_venda: number | null
        }
        Insert: {
          area_privativa?: number | null
          area_total?: number | null
          bloco: string
          id?: string
          id_empreendimento: string
          tipo?: string | null
          unidade: string
          vagas?: number | null
          valor_avaliacao?: number | null
          valor_venda?: number | null
        }
        Update: {
          area_privativa?: number | null
          area_total?: number | null
          bloco?: string
          id?: string
          id_empreendimento?: string
          tipo?: string | null
          unidade?: string
          vagas?: number | null
          valor_avaliacao?: number | null
          valor_venda?: number | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      usuario_perfil: {
        Row: {
          atribuido_em: string
          atribuido_por: string | null
          perfil_id: string
          user_id: string
        }
        Insert: {
          atribuido_em?: string
          atribuido_por?: string | null
          perfil_id: string
          user_id: string
        }
        Update: {
          atribuido_em?: string
          atribuido_por?: string | null
          perfil_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_perfil_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis_acesso"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      gerente_do_meu_time: { Args: never; Returns: string }
      gerente_ve_simulacao: {
        Args: { _dono: string; _gerente: string }
        Returns: boolean
      }
      get_team_corretor_ids: {
        Args: { _gerente_id: string }
        Returns: string[]
      }
      get_team_ids_for_user: {
        Args: { _role: string; _user_id: string }
        Returns: string[]
      }
      has_permission: {
        Args: { _permissao: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      pode_aprovar: { Args: { _user_id: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "gerente" | "corretor"
      campaign_status: "pendente" | "aprovada" | "rejeitada"
      proposal_status: "rascunho" | "enviada" | "aprovada" | "cancelada"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["admin", "gerente", "corretor"],
      campaign_status: ["pendente", "aprovada", "rejeitada"],
      proposal_status: ["rascunho", "enviada", "aprovada", "cancelada"],
    },
  },
} as const
