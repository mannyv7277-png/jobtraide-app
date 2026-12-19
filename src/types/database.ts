export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string;
          actor_agent_id: string | null;
          actor_type: Database["public"]["Enums"]["actor_type"];
          actor_user_id: string | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          metadata: NonNullable<Json>;
          summary: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_agent_id?: string | null;
          actor_type: Database["public"]["Enums"]["actor_type"];
          actor_user_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          metadata?: NonNullable<Json>;
          summary: string;
          workspace_id: string;
        };
        Update: {
          action?: string;
          actor_agent_id?: string | null;
          actor_type?: Database["public"]["Enums"]["actor_type"];
          actor_user_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          metadata?: NonNullable<Json>;
          summary?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activity_logs_actor_agent_id_fkey";
            columns: ["actor_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_logs_actor_user_id_fkey";
            columns: ["actor_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "activity_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "activity_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "activity_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      agent_memory: {
        Row: {
          agent_id: string | null;
          contact_id: string | null;
          content: string;
          id: string;
          kind: string;
          thread_id: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          contact_id?: string | null;
          content: string;
          id?: string;
          kind?: string;
          thread_id?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          agent_id?: string | null;
          contact_id?: string | null;
          content?: string;
          id?: string;
          kind?: string;
          thread_id?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agent_memory_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_memory_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_memory_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "threads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_memory_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "agent_memory_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "agent_memory_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "agent_memory_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      agents: {
        Row: {
          breaker_warned_at: string | null;
          channels: NonNullable<Json>;
          color: string | null;
          created_at: string;
          current_task: string | null;
          description: string | null;
          enabled: boolean;
          handoff_condition: string | null;
          icon: string | null;
          id: string;
          instructions: string | null;
          key: Database["public"]["Enums"]["agent_key"];
          max_unanswered_messages: number;
          model_tier: Database["public"]["Enums"]["model_tier"];
          name: string;
          paused_at: string | null;
          paused_reason: string | null;
          position: number;
          progress_pct: number | null;
          status: Database["public"]["Enums"]["agent_status"];
          tone: string;
          updated_at: string;
          working_hours: NonNullable<Json>;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          breaker_warned_at?: string | null;
          channels?: NonNullable<Json>;
          color?: string | null;
          created_at?: string;
          current_task?: string | null;
          description?: string | null;
          enabled?: boolean;
          handoff_condition?: string | null;
          icon?: string | null;
          id?: string;
          instructions?: string | null;
          key: Database["public"]["Enums"]["agent_key"];
          max_unanswered_messages?: number;
          model_tier?: Database["public"]["Enums"]["model_tier"];
          name: string;
          paused_at?: string | null;
          paused_reason?: string | null;
          position?: number;
          progress_pct?: number | null;
          status?: Database["public"]["Enums"]["agent_status"];
          tone?: string;
          updated_at?: string;
          working_hours?: NonNullable<Json>;
          workspace_id: string;
        };
        Update: {
          breaker_warned_at?: string | null;
          channels?: NonNullable<Json>;
          color?: string | null;
          created_at?: string;
          current_task?: string | null;
          description?: string | null;
          enabled?: boolean;
          handoff_condition?: string | null;
          icon?: string | null;
          id?: string;
          instructions?: string | null;
          key?: Database["public"]["Enums"]["agent_key"];
          max_unanswered_messages?: number;
          model_tier?: Database["public"]["Enums"]["model_tier"];
          name?: string;
          paused_at?: string | null;
          paused_reason?: string | null;
          position?: number;
          progress_pct?: number | null;
          status?: Database["public"]["Enums"]["agent_status"];
          tone?: string;
          updated_at?: string;
          working_hours?: NonNullable<Json>;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "agents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "agents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "agents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_usage: {
        Row: {
          agent_id: string | null;
          cost_usd_micros: number;
          created_at: string;
          id: string;
          input_tokens: number;
          model: string;
          output_tokens: number;
          run_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          cost_usd_micros?: number;
          created_at?: string;
          id?: string;
          input_tokens?: number;
          model: string;
          output_tokens?: number;
          run_id?: string | null;
          workspace_id: string;
        };
        Update: {
          agent_id?: string | null;
          cost_usd_micros?: number;
          created_at?: string;
          id?: string;
          input_tokens?: number;
          model?: string;
          output_tokens?: number;
          run_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_usage_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "workflow_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "ai_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "ai_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "ai_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      announcements: {
        Row: {
          audience: string;
          author_user_id: string | null;
          body: string;
          id: string;
          published_at: string;
          title: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          audience?: string;
          author_user_id?: string | null;
          body: string;
          id?: string;
          published_at?: string;
          title: string;
          workspace_id: string;
        };
        Update: {
          audience?: string;
          author_user_id?: string | null;
          body?: string;
          id?: string;
          published_at?: string;
          title?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcements_author_user_id_fkey";
            columns: ["author_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcements_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "announcements_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "announcements_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "announcements_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      appointments: {
        Row: {
          assigned_field_member_id: string | null;
          assigned_user_id: string | null;
          booked_by_agent_id: string | null;
          contact_id: string;
          created_at: string;
          ends_at: string;
          enquiry_id: string | null;
          google_event_id: string | null;
          id: string;
          job_id: string | null;
          kind: string;
          reminder_24h_sent_at: string | null;
          reminder_morning_sent_at: string | null;
          starts_at: string;
          status: string;
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_field_member_id?: string | null;
          assigned_user_id?: string | null;
          booked_by_agent_id?: string | null;
          contact_id: string;
          created_at?: string;
          ends_at: string;
          enquiry_id?: string | null;
          google_event_id?: string | null;
          id?: string;
          job_id?: string | null;
          kind?: string;
          reminder_24h_sent_at?: string | null;
          reminder_morning_sent_at?: string | null;
          starts_at: string;
          status?: string;
          title: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          assigned_field_member_id?: string | null;
          assigned_user_id?: string | null;
          booked_by_agent_id?: string | null;
          contact_id?: string;
          created_at?: string;
          ends_at?: string;
          enquiry_id?: string | null;
          google_event_id?: string | null;
          id?: string;
          job_id?: string | null;
          kind?: string;
          reminder_24h_sent_at?: string | null;
          reminder_morning_sent_at?: string | null;
          starts_at?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_agent_fk";
            columns: ["booked_by_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_assigned_field_member_id_fkey";
            columns: ["assigned_field_member_id"];
            isOneToOne: false;
            referencedRelation: "field_team_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_assigned_user_id_fkey";
            columns: ["assigned_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_enquiry_id_fkey";
            columns: ["enquiry_id"];
            isOneToOne: false;
            referencedRelation: "enquiries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      approvals: {
        Row: {
          action_payload: NonNullable<Json>;
          contact_id: string | null;
          created_at: string;
          decided_at: string | null;
          decided_by_user_id: string | null;
          decision_note: string | null;
          draft_body: string | null;
          enquiry_id: string | null;
          executed_at: string | null;
          execution_error: string | null;
          expires_at: string | null;
          id: string;
          invoice_id: string | null;
          job_id: string | null;
          kind: Database["public"]["Enums"]["approval_kind"];
          quote_id: string | null;
          requested_by_agent_id: string | null;
          rule_key: string | null;
          status: Database["public"]["Enums"]["approval_status"];
          summary: string | null;
          thread_id: string | null;
          title: string;
          workflow_run_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          action_payload: NonNullable<Json>;
          contact_id?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by_user_id?: string | null;
          decision_note?: string | null;
          draft_body?: string | null;
          enquiry_id?: string | null;
          executed_at?: string | null;
          execution_error?: string | null;
          expires_at?: string | null;
          id?: string;
          invoice_id?: string | null;
          job_id?: string | null;
          kind?: Database["public"]["Enums"]["approval_kind"];
          quote_id?: string | null;
          requested_by_agent_id?: string | null;
          rule_key?: string | null;
          status?: Database["public"]["Enums"]["approval_status"];
          summary?: string | null;
          thread_id?: string | null;
          title: string;
          workflow_run_id?: string | null;
          workspace_id: string;
        };
        Update: {
          action_payload?: NonNullable<Json>;
          contact_id?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by_user_id?: string | null;
          decision_note?: string | null;
          draft_body?: string | null;
          enquiry_id?: string | null;
          executed_at?: string | null;
          execution_error?: string | null;
          expires_at?: string | null;
          id?: string;
          invoice_id?: string | null;
          job_id?: string | null;
          kind?: Database["public"]["Enums"]["approval_kind"];
          quote_id?: string | null;
          requested_by_agent_id?: string | null;
          rule_key?: string | null;
          status?: Database["public"]["Enums"]["approval_status"];
          summary?: string | null;
          thread_id?: string | null;
          title?: string;
          workflow_run_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approvals_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_decided_by_user_id_fkey";
            columns: ["decided_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_enquiry_id_fkey";
            columns: ["enquiry_id"];
            isOneToOne: false;
            referencedRelation: "enquiries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_requested_by_agent_id_fkey";
            columns: ["requested_by_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_run_fk";
            columns: ["workflow_run_id"];
            isOneToOne: false;
            referencedRelation: "workflow_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "threads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "approvals_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "approvals_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "approvals_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      automations: {
        Row: {
          agent_id: string | null;
          category: Database["public"]["Enums"]["automation_category"];
          color: string | null;
          description: string | null;
          enabled: boolean;
          icon: string | null;
          id: string;
          key: string;
          minutes_saved_per_run: number;
          name: string;
          position: number;
          workflow_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          category: Database["public"]["Enums"]["automation_category"];
          color?: string | null;
          description?: string | null;
          enabled?: boolean;
          icon?: string | null;
          id?: string;
          key: string;
          minutes_saved_per_run?: number;
          name: string;
          position?: number;
          workflow_id?: string | null;
          workspace_id: string;
        };
        Update: {
          agent_id?: string | null;
          category?: Database["public"]["Enums"]["automation_category"];
          color?: string | null;
          description?: string | null;
          enabled?: boolean;
          icon?: string | null;
          id?: string;
          key?: string;
          minutes_saved_per_run?: number;
          name?: string;
          position?: number;
          workflow_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automations_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automations_workflow_id_fkey";
            columns: ["workflow_id"];
            isOneToOne: false;
            referencedRelation: "workflows";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      call_logs: {
        Row: {
          contact_id: string | null;
          created_at: string;
          direction: Database["public"]["Enums"]["message_direction"];
          duration_seconds: number | null;
          from_number: string;
          id: string;
          missed: boolean;
          recording_url: string | null;
          status: string | null;
          text_back_sent_at: string | null;
          to_number: string;
          transcript: string | null;
          twilio_call_sid: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id?: string | null;
          created_at?: string;
          direction?: Database["public"]["Enums"]["message_direction"];
          duration_seconds?: number | null;
          from_number: string;
          id?: string;
          missed?: boolean;
          recording_url?: string | null;
          status?: string | null;
          text_back_sent_at?: string | null;
          to_number: string;
          transcript?: string | null;
          twilio_call_sid?: string | null;
          workspace_id: string;
        };
        Update: {
          contact_id?: string | null;
          created_at?: string;
          direction?: Database["public"]["Enums"]["message_direction"];
          duration_seconds?: number | null;
          from_number?: string;
          id?: string;
          missed?: boolean;
          recording_url?: string | null;
          status?: string | null;
          text_back_sent_at?: string | null;
          to_number?: string;
          transcript?: string | null;
          twilio_call_sid?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "call_logs_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "call_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "call_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "call_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "call_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      contacts: {
        Row: {
          address_line1: string | null;
          city: string | null;
          company_name: string | null;
          created_at: string;
          custom: NonNullable<Json>;
          division_key: string | null;
          do_not_contact: boolean;
          email: string | null;
          email_opted_out_at: string | null;
          full_name: string | null;
          id: string;
          last_activity_at: string | null;
          last_inbound_at: string | null;
          last_outbound_at: string | null;
          notes: string | null;
          phone: string | null;
          preferred_channel: Database["public"]["Enums"]["channel_type"] | null;
          sms_consent: boolean;
          sms_opted_out_at: string | null;
          source: string | null;
          state: string | null;
          tags: string[];
          type: Database["public"]["Enums"]["contact_type"];
          updated_at: string;
          workspace_id: string;
          zip: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_line1?: string | null;
          city?: string | null;
          company_name?: string | null;
          created_at?: string;
          custom?: NonNullable<Json>;
          division_key?: string | null;
          do_not_contact?: boolean;
          email?: string | null;
          email_opted_out_at?: string | null;
          full_name?: string | null;
          id?: string;
          last_activity_at?: string | null;
          last_inbound_at?: string | null;
          last_outbound_at?: string | null;
          notes?: string | null;
          phone?: string | null;
          preferred_channel?:
            Database["public"]["Enums"]["channel_type"] | null;
          sms_consent?: boolean;
          sms_opted_out_at?: string | null;
          source?: string | null;
          state?: string | null;
          tags?: string[];
          type?: Database["public"]["Enums"]["contact_type"];
          updated_at?: string;
          workspace_id: string;
          zip?: string | null;
        };
        Update: {
          address_line1?: string | null;
          city?: string | null;
          company_name?: string | null;
          created_at?: string;
          custom?: NonNullable<Json>;
          division_key?: string | null;
          do_not_contact?: boolean;
          email?: string | null;
          email_opted_out_at?: string | null;
          full_name?: string | null;
          id?: string;
          last_activity_at?: string | null;
          last_inbound_at?: string | null;
          last_outbound_at?: string | null;
          notes?: string | null;
          phone?: string | null;
          preferred_channel?:
            Database["public"]["Enums"]["channel_type"] | null;
          sms_consent?: boolean;
          sms_opted_out_at?: string | null;
          source?: string | null;
          state?: string | null;
          tags?: string[];
          type?: Database["public"]["Enums"]["contact_type"];
          updated_at?: string;
          workspace_id?: string;
          zip?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "contacts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "contacts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "contacts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "contacts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      enquiries: {
        Row: {
          ai_enabled: boolean;
          assigned_agent_id: string | null;
          assigned_user_id: string | null;
          budget_cents: number | null;
          contact_id: string;
          created_at: string;
          division_key: string | null;
          estimated_value_cents: number | null;
          first_response_seconds: number | null;
          id: string;
          in_service_area: boolean | null;
          lost_at: string | null;
          lost_reason: string | null;
          qualification: NonNullable<Json>;
          qualification_score: number | null;
          qualified: boolean | null;
          stage_id: string | null;
          summary: string | null;
          updated_at: string;
          won_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          ai_enabled?: boolean;
          assigned_agent_id?: string | null;
          assigned_user_id?: string | null;
          budget_cents?: number | null;
          contact_id: string;
          created_at?: string;
          division_key?: string | null;
          estimated_value_cents?: number | null;
          first_response_seconds?: number | null;
          id?: string;
          in_service_area?: boolean | null;
          lost_at?: string | null;
          lost_reason?: string | null;
          qualification?: NonNullable<Json>;
          qualification_score?: number | null;
          qualified?: boolean | null;
          stage_id?: string | null;
          summary?: string | null;
          updated_at?: string;
          won_at?: string | null;
          workspace_id: string;
        };
        Update: {
          ai_enabled?: boolean;
          assigned_agent_id?: string | null;
          assigned_user_id?: string | null;
          budget_cents?: number | null;
          contact_id?: string;
          created_at?: string;
          division_key?: string | null;
          estimated_value_cents?: number | null;
          first_response_seconds?: number | null;
          id?: string;
          in_service_area?: boolean | null;
          lost_at?: string | null;
          lost_reason?: string | null;
          qualification?: NonNullable<Json>;
          qualification_score?: number | null;
          qualified?: boolean | null;
          stage_id?: string | null;
          summary?: string | null;
          updated_at?: string;
          won_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enquiries_agent_fk";
            columns: ["assigned_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enquiries_assigned_user_id_fkey";
            columns: ["assigned_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enquiries_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enquiries_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_stages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enquiries_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "enquiries_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "enquiries_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "enquiries_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      field_team_members: {
        Row: {
          active: boolean;
          color: string | null;
          created_at: string;
          crew_name: string | null;
          full_name: string;
          id: string;
          phone: string | null;
          role_title: string | null;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          color?: string | null;
          created_at?: string;
          crew_name?: string | null;
          full_name: string;
          id?: string;
          phone?: string | null;
          role_title?: string | null;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          active?: boolean;
          color?: string | null;
          created_at?: string;
          crew_name?: string | null;
          full_name?: string;
          id?: string;
          phone?: string | null;
          role_title?: string | null;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "field_team_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "field_team_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "field_team_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "field_team_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "field_team_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_connections: {
        Row: {
          config: NonNullable<Json>;
          id: string;
          last_checked_at: string | null;
          last_error: string | null;
          provider: string;
          secret_ref: string | null;
          status: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          config?: NonNullable<Json>;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          provider: string;
          secret_ref?: string | null;
          status?: string;
          workspace_id: string;
        };
        Update: {
          config?: NonNullable<Json>;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          provider?: string;
          secret_ref?: string | null;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "integration_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "integration_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "integration_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          amount_cents: number;
          contact_id: string;
          created_at: string;
          due_on: string | null;
          external_ids: NonNullable<Json>;
          id: string;
          issued_on: string | null;
          job_id: string | null;
          last_reminder_at: string | null;
          late_fee_cents: number;
          number: string;
          paid_at: string | null;
          paid_cents: number;
          payment_link_url: string | null;
          public_token: string | null;
          quote_id: string | null;
          receipt_sent_at: string | null;
          reminder_count: number;
          stage_label: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          contact_id: string;
          created_at?: string;
          due_on?: string | null;
          external_ids?: NonNullable<Json>;
          id?: string;
          issued_on?: string | null;
          job_id?: string | null;
          last_reminder_at?: string | null;
          late_fee_cents?: number;
          number: string;
          paid_at?: string | null;
          paid_cents?: number;
          payment_link_url?: string | null;
          public_token?: string | null;
          quote_id?: string | null;
          receipt_sent_at?: string | null;
          reminder_count?: number;
          stage_label?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          amount_cents?: number;
          contact_id?: string;
          created_at?: string;
          due_on?: string | null;
          external_ids?: NonNullable<Json>;
          id?: string;
          issued_on?: string | null;
          job_id?: string | null;
          last_reminder_at?: string | null;
          late_fee_cents?: number;
          number?: string;
          paid_at?: string | null;
          paid_cents?: number;
          payment_link_url?: string | null;
          public_token?: string | null;
          quote_id?: string | null;
          receipt_sent_at?: string | null;
          reminder_count?: number;
          stage_label?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "invoices_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "invoices_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "invoices_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      job_assignments: {
        Row: {
          field_member_id: string;
          id: string;
          job_id: string;
          outdoor: boolean;
          task_label: string | null;
          work_date: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          field_member_id: string;
          id?: string;
          job_id: string;
          outdoor?: boolean;
          task_label?: string | null;
          work_date: string;
          workspace_id: string;
        };
        Update: {
          field_member_id?: string;
          id?: string;
          job_id?: string;
          outdoor?: boolean;
          task_label?: string | null;
          work_date?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_assignments_field_member_id_fkey";
            columns: ["field_member_id"];
            isOneToOne: false;
            referencedRelation: "field_team_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_assignments_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_assignments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "job_assignments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "job_assignments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "job_assignments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      job_updates: {
        Row: {
          author_field_member_id: string | null;
          author_user_id: string | null;
          created_at: string;
          id: string;
          job_id: string;
          notes: string | null;
          photo_paths: string[];
          progress_pct: number | null;
          shared_with_client_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_field_member_id?: string | null;
          author_user_id?: string | null;
          created_at?: string;
          id?: string;
          job_id: string;
          notes?: string | null;
          photo_paths?: string[];
          progress_pct?: number | null;
          shared_with_client_at?: string | null;
          workspace_id: string;
        };
        Update: {
          author_field_member_id?: string | null;
          author_user_id?: string | null;
          created_at?: string;
          id?: string;
          job_id?: string;
          notes?: string | null;
          photo_paths?: string[];
          progress_pct?: number | null;
          shared_with_client_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_updates_author_field_member_id_fkey";
            columns: ["author_field_member_id"];
            isOneToOne: false;
            referencedRelation: "field_team_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_updates_author_user_id_fkey";
            columns: ["author_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_updates_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_updates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "job_updates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "job_updates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "job_updates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      jobs: {
        Row: {
          budget_materials_cents: number | null;
          completed_at: string | null;
          contact_id: string;
          contract_value_cents: number;
          created_at: string;
          division_key: string | null;
          end_date: string | null;
          enquiry_id: string | null;
          id: string;
          last_client_update_at: string | null;
          lead_field_member_id: string | null;
          progress_pct: number;
          site_address: string | null;
          site_zip: string | null;
          start_date: string | null;
          status: Database["public"]["Enums"]["job_status"];
          title: string;
          updated_at: string;
          weather_sensitive: boolean;
          won_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          budget_materials_cents?: number | null;
          completed_at?: string | null;
          contact_id: string;
          contract_value_cents?: number;
          created_at?: string;
          division_key?: string | null;
          end_date?: string | null;
          enquiry_id?: string | null;
          id?: string;
          last_client_update_at?: string | null;
          lead_field_member_id?: string | null;
          progress_pct?: number;
          site_address?: string | null;
          site_zip?: string | null;
          start_date?: string | null;
          status?: Database["public"]["Enums"]["job_status"];
          title: string;
          updated_at?: string;
          weather_sensitive?: boolean;
          won_at?: string | null;
          workspace_id: string;
        };
        Update: {
          budget_materials_cents?: number | null;
          completed_at?: string | null;
          contact_id?: string;
          contract_value_cents?: number;
          created_at?: string;
          division_key?: string | null;
          end_date?: string | null;
          enquiry_id?: string | null;
          id?: string;
          last_client_update_at?: string | null;
          lead_field_member_id?: string | null;
          progress_pct?: number;
          site_address?: string | null;
          site_zip?: string | null;
          start_date?: string | null;
          status?: Database["public"]["Enums"]["job_status"];
          title?: string;
          updated_at?: string;
          weather_sensitive?: boolean;
          won_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jobs_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_enquiry_id_fkey";
            columns: ["enquiry_id"];
            isOneToOne: false;
            referencedRelation: "enquiries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_lead_field_member_id_fkey";
            columns: ["lead_field_member_id"];
            isOneToOne: false;
            referencedRelation: "field_team_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          approval_id: string | null;
          attachments: NonNullable<Json>;
          body: string | null;
          channel: Database["public"]["Enums"]["channel_type"];
          contact_id: string | null;
          created_at: string;
          delivered_at: string | null;
          direction: Database["public"]["Enums"]["message_direction"];
          error: string | null;
          html_body: string | null;
          id: string;
          is_dry_run: boolean;
          provider_message_id: string | null;
          provider_meta: NonNullable<Json>;
          read_at: string | null;
          scheduled_for: string | null;
          sent_at: string | null;
          sent_by_agent_id: string | null;
          sent_by_user_id: string | null;
          status: Database["public"]["Enums"]["message_status"];
          thread_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id?: string | null;
          attachments?: NonNullable<Json>;
          body?: string | null;
          channel: Database["public"]["Enums"]["channel_type"];
          contact_id?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          direction: Database["public"]["Enums"]["message_direction"];
          error?: string | null;
          html_body?: string | null;
          id?: string;
          is_dry_run?: boolean;
          provider_message_id?: string | null;
          provider_meta?: NonNullable<Json>;
          read_at?: string | null;
          scheduled_for?: string | null;
          sent_at?: string | null;
          sent_by_agent_id?: string | null;
          sent_by_user_id?: string | null;
          status?: Database["public"]["Enums"]["message_status"];
          thread_id: string;
          workspace_id: string;
        };
        Update: {
          approval_id?: string | null;
          attachments?: NonNullable<Json>;
          body?: string | null;
          channel?: Database["public"]["Enums"]["channel_type"];
          contact_id?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          direction?: Database["public"]["Enums"]["message_direction"];
          error?: string | null;
          html_body?: string | null;
          id?: string;
          is_dry_run?: boolean;
          provider_message_id?: string | null;
          provider_meta?: NonNullable<Json>;
          read_at?: string | null;
          scheduled_for?: string | null;
          sent_at?: string | null;
          sent_by_agent_id?: string | null;
          sent_by_user_id?: string | null;
          status?: Database["public"]["Enums"]["message_status"];
          thread_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_agent_fk";
            columns: ["sent_by_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sent_by_user_id_fkey";
            columns: ["sent_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "threads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "messages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "messages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "messages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          body: string | null;
          created_at: string;
          id: string;
          link: string | null;
          read_at: string | null;
          title: string;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          id?: string;
          link?: string | null;
          read_at?: string | null;
          title: string;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          id?: string;
          link?: string | null;
          read_at?: string | null;
          title?: string;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_cents: number;
          external_id: string | null;
          id: string;
          invoice_id: string;
          method: string | null;
          note: string | null;
          received_at: string;
          recorded_by: string | null;
          reference: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          external_id?: string | null;
          id?: string;
          invoice_id: string;
          method?: string | null;
          note?: string | null;
          received_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          workspace_id: string;
        };
        Update: {
          amount_cents?: number;
          external_id?: string | null;
          id?: string;
          invoice_id?: string;
          method?: string | null;
          note?: string | null;
          received_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "payments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "payments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "payments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      pipeline_stages: {
        Row: {
          id: string;
          is_lost: boolean;
          is_won: boolean;
          key: string;
          label: string;
          position: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          is_lost?: boolean;
          is_won?: boolean;
          key: string;
          label: string;
          position: number;
          workspace_id: string;
        };
        Update: {
          id?: string;
          is_lost?: boolean;
          is_won?: boolean;
          key?: string;
          label?: string;
          position?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "pipeline_stages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "pipeline_stages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "pipeline_stages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          full_name: string | null;
          id: string;
          is_platform_admin: boolean;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string | null;
          id: string;
          is_platform_admin?: boolean;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string | null;
          id?: string;
          is_platform_admin?: boolean;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      quotes: {
        Row: {
          accepted_name: string | null;
          contact_id: string;
          cost_cents: number | null;
          created_at: string;
          decided_at: string | null;
          decline_reason: string | null;
          discount_cents: number;
          enquiry_id: string | null;
          follow_up_step: number;
          id: string;
          job_id: string | null;
          last_follow_up_at: string | null;
          line_items: NonNullable<Json>;
          margin_pct: number | null;
          number: string;
          pdf_path: string | null;
          prepared_by_user_id: string | null;
          public_token: string | null;
          reviewed_by_user_id: string | null;
          sent_at: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal_cents: number;
          tax_cents: number;
          total_cents: number;
          updated_at: string;
          valid_until: string | null;
          viewed_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_name?: string | null;
          contact_id: string;
          cost_cents?: number | null;
          created_at?: string;
          decided_at?: string | null;
          decline_reason?: string | null;
          discount_cents?: number;
          enquiry_id?: string | null;
          follow_up_step?: number;
          id?: string;
          job_id?: string | null;
          last_follow_up_at?: string | null;
          line_items?: NonNullable<Json>;
          margin_pct?: number | null;
          number: string;
          pdf_path?: string | null;
          prepared_by_user_id?: string | null;
          public_token?: string | null;
          reviewed_by_user_id?: string | null;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["quote_status"];
          subtotal_cents?: number;
          tax_cents?: number;
          total_cents?: number;
          updated_at?: string;
          valid_until?: string | null;
          viewed_at?: string | null;
          workspace_id: string;
        };
        Update: {
          accepted_name?: string | null;
          contact_id?: string;
          cost_cents?: number | null;
          created_at?: string;
          decided_at?: string | null;
          decline_reason?: string | null;
          discount_cents?: number;
          enquiry_id?: string | null;
          follow_up_step?: number;
          id?: string;
          job_id?: string | null;
          last_follow_up_at?: string | null;
          line_items?: NonNullable<Json>;
          margin_pct?: number | null;
          number?: string;
          pdf_path?: string | null;
          prepared_by_user_id?: string | null;
          public_token?: string | null;
          reviewed_by_user_id?: string | null;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["quote_status"];
          subtotal_cents?: number;
          tax_cents?: number;
          total_cents?: number;
          updated_at?: string;
          valid_until?: string | null;
          viewed_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quotes_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotes_enquiry_id_fkey";
            columns: ["enquiry_id"];
            isOneToOne: false;
            referencedRelation: "enquiries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotes_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotes_prepared_by_user_id_fkey";
            columns: ["prepared_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotes_reviewed_by_user_id_fkey";
            columns: ["reviewed_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      reviews: {
        Row: {
          author_name: string | null;
          body: string | null;
          contact_id: string | null;
          created_at: string;
          external_id: string | null;
          id: string;
          job_id: string | null;
          rating: number | null;
          replied_at: string | null;
          reply_draft: string | null;
          source: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_name?: string | null;
          body?: string | null;
          contact_id?: string | null;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          job_id?: string | null;
          rating?: number | null;
          replied_at?: string | null;
          reply_draft?: string | null;
          source?: string;
          workspace_id: string;
        };
        Update: {
          author_name?: string | null;
          body?: string | null;
          contact_id?: string | null;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          job_id?: string | null;
          rating?: number | null;
          replied_at?: string | null;
          reply_draft?: string | null;
          source?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "reviews_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "reviews_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "reviews_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      subcontractors: {
        Row: {
          coi_carrier: string | null;
          coi_document_path: string | null;
          coi_expires_on: string | null;
          coi_policy_number: string | null;
          company_name: string;
          contact_name: string | null;
          created_at: string;
          email: string | null;
          id: string;
          license_expires_on: string | null;
          license_number: string | null;
          notes: string | null;
          phone: string | null;
          rating: number | null;
          trade: string | null;
          updated_at: string;
          w9_on_file: boolean;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          coi_carrier?: string | null;
          coi_document_path?: string | null;
          coi_expires_on?: string | null;
          coi_policy_number?: string | null;
          company_name: string;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          license_expires_on?: string | null;
          license_number?: string | null;
          notes?: string | null;
          phone?: string | null;
          rating?: number | null;
          trade?: string | null;
          updated_at?: string;
          w9_on_file?: boolean;
          workspace_id: string;
        };
        Update: {
          coi_carrier?: string | null;
          coi_document_path?: string | null;
          coi_expires_on?: string | null;
          coi_policy_number?: string | null;
          company_name?: string;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          license_expires_on?: string | null;
          license_number?: string | null;
          notes?: string | null;
          phone?: string | null;
          rating?: number | null;
          trade?: string | null;
          updated_at?: string;
          w9_on_file?: boolean;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subcontractors_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "subcontractors_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "subcontractors_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "subcontractors_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      supervisor_decisions: {
        Row: {
          agent_id: string | null;
          created_at: string;
          detail: string | null;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          kind: string;
          title: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          created_at?: string;
          detail?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          kind: string;
          title: string;
          workspace_id: string;
        };
        Update: {
          agent_id?: string | null;
          created_at?: string;
          detail?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          kind?: string;
          title?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supervisor_decisions_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supervisor_decisions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supervisor_decisions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supervisor_decisions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supervisor_decisions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      supervisor_rules: {
        Row: {
          config: NonNullable<Json>;
          description: string | null;
          enabled: boolean;
          id: string;
          key: string;
          label: string;
          position: number;
          updated_at: string;
          updated_by_user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          config?: NonNullable<Json>;
          description?: string | null;
          enabled?: boolean;
          id?: string;
          key: string;
          label: string;
          position?: number;
          updated_at?: string;
          updated_by_user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          config?: NonNullable<Json>;
          description?: string | null;
          enabled?: boolean;
          id?: string;
          key?: string;
          label?: string;
          position?: number;
          updated_at?: string;
          updated_by_user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supervisor_rules_updated_by_user_id_fkey";
            columns: ["updated_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supervisor_rules_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supervisor_rules_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supervisor_rules_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supervisor_rules_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_quotes: {
        Row: {
          budget_cents: number | null;
          flagged: boolean;
          id: string;
          items: NonNullable<Json>;
          job_id: string | null;
          ordered_at: string | null;
          parsed_by_agent_id: string | null;
          received_at: string;
          source_message_id: string | null;
          supplier_id: string | null;
          total_cents: number | null;
          variance_pct: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          budget_cents?: number | null;
          flagged?: boolean;
          id?: string;
          items?: NonNullable<Json>;
          job_id?: string | null;
          ordered_at?: string | null;
          parsed_by_agent_id?: string | null;
          received_at?: string;
          source_message_id?: string | null;
          supplier_id?: string | null;
          total_cents?: number | null;
          variance_pct?: number | null;
          workspace_id: string;
        };
        Update: {
          budget_cents?: number | null;
          flagged?: boolean;
          id?: string;
          items?: NonNullable<Json>;
          job_id?: string | null;
          ordered_at?: string | null;
          parsed_by_agent_id?: string | null;
          received_at?: string;
          source_message_id?: string | null;
          supplier_id?: string | null;
          total_cents?: number | null;
          variance_pct?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_quotes_agent_fk";
            columns: ["parsed_by_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_quotes_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_quotes_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supplier_quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supplier_quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "supplier_quotes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          categories: string[];
          contact_name: string | null;
          created_at: string;
          email: string | null;
          id: string;
          name: string;
          phone: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          categories?: string[];
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          name: string;
          phone?: string | null;
          workspace_id: string;
        };
        Update: {
          categories?: string[];
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          name?: string;
          phone?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "suppliers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "suppliers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "suppliers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "suppliers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          assigned_user_id: string | null;
          contact_id: string | null;
          created_at: string;
          created_by_agent_id: string | null;
          description: string | null;
          due_at: string | null;
          enquiry_id: string | null;
          id: string;
          job_id: string | null;
          priority: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_user_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by_agent_id?: string | null;
          description?: string | null;
          due_at?: string | null;
          enquiry_id?: string | null;
          id?: string;
          job_id?: string | null;
          priority?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          assigned_user_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          created_by_agent_id?: string | null;
          description?: string | null;
          due_at?: string | null;
          enquiry_id?: string | null;
          id?: string;
          job_id?: string | null;
          priority?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_agent_fk";
            columns: ["created_by_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_assigned_user_id_fkey";
            columns: ["assigned_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_enquiry_id_fkey";
            columns: ["enquiry_id"];
            isOneToOne: false;
            referencedRelation: "enquiries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      threads: {
        Row: {
          ai_enabled: boolean;
          assigned_agent_id: string | null;
          channel: Database["public"]["Enums"]["channel_type"];
          contact_id: string;
          created_at: string;
          enquiry_id: string | null;
          id: string;
          job_id: string | null;
          last_message_at: string | null;
          last_message_preview: string | null;
          needs_human: boolean;
          status_label: string | null;
          subject: string | null;
          takeover_by_user_id: string | null;
          unanswered_outbound_count: number;
          unread_count: number;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          ai_enabled?: boolean;
          assigned_agent_id?: string | null;
          channel: Database["public"]["Enums"]["channel_type"];
          contact_id: string;
          created_at?: string;
          enquiry_id?: string | null;
          id?: string;
          job_id?: string | null;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          needs_human?: boolean;
          status_label?: string | null;
          subject?: string | null;
          takeover_by_user_id?: string | null;
          unanswered_outbound_count?: number;
          unread_count?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          ai_enabled?: boolean;
          assigned_agent_id?: string | null;
          channel?: Database["public"]["Enums"]["channel_type"];
          contact_id?: string;
          created_at?: string;
          enquiry_id?: string | null;
          id?: string;
          job_id?: string | null;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          needs_human?: boolean;
          status_label?: string | null;
          subject?: string | null;
          takeover_by_user_id?: string | null;
          unanswered_outbound_count?: number;
          unread_count?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "threads_agent_fk";
            columns: ["assigned_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "threads_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "threads_enquiry_id_fkey";
            columns: ["enquiry_id"];
            isOneToOne: false;
            referencedRelation: "enquiries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "threads_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "threads_takeover_by_user_id_fkey";
            columns: ["takeover_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "threads_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "threads_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "threads_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "threads_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      weather_snapshots: {
        Row: {
          fetched_at: string;
          forecast_date: string;
          id: string;
          rain_probability_pct: number | null;
          raw: Json | null;
          temp_max_f: number | null;
          temp_min_f: number | null;
          wind_mph: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          fetched_at?: string;
          forecast_date: string;
          id?: string;
          rain_probability_pct?: number | null;
          raw?: Json | null;
          temp_max_f?: number | null;
          temp_min_f?: number | null;
          wind_mph?: number | null;
          workspace_id: string;
        };
        Update: {
          fetched_at?: string;
          forecast_date?: string;
          id?: string;
          rain_probability_pct?: number | null;
          raw?: Json | null;
          temp_max_f?: number | null;
          temp_min_f?: number | null;
          wind_mph?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "weather_snapshots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "weather_snapshots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "weather_snapshots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "weather_snapshots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_events: {
        Row: {
          error: string | null;
          external_id: string | null;
          id: string;
          payload: NonNullable<Json>;
          processed_at: string | null;
          provider: string;
          received_at: string;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          error?: string | null;
          external_id?: string | null;
          id?: string;
          payload: NonNullable<Json>;
          processed_at?: string | null;
          provider: string;
          received_at?: string;
          workspace_id?: string | null;
        };
        Update: {
          error?: string | null;
          external_id?: string | null;
          id?: string;
          payload?: NonNullable<Json>;
          processed_at?: string | null;
          provider?: string;
          received_at?: string;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "webhook_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "webhook_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "webhook_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      wins: {
        Row: {
          contact_id: string | null;
          created_at: string;
          division_key: string | null;
          id: string;
          job_id: string | null;
          note: string | null;
          recorded_by_user_id: string | null;
          value_cents: number;
          won_on: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id?: string | null;
          created_at?: string;
          division_key?: string | null;
          id?: string;
          job_id?: string | null;
          note?: string | null;
          recorded_by_user_id?: string | null;
          value_cents: number;
          won_on?: string;
          workspace_id: string;
        };
        Update: {
          contact_id?: string | null;
          created_at?: string;
          division_key?: string | null;
          id?: string;
          job_id?: string | null;
          note?: string | null;
          recorded_by_user_id?: string | null;
          value_cents?: number;
          won_on?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wins_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wins_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wins_recorded_by_user_id_fkey";
            columns: ["recorded_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workflow_run_steps: {
        Row: {
          error: string | null;
          finished_at: string | null;
          id: string;
          input: Json | null;
          node_id: string;
          node_type: string;
          output: Json | null;
          run_id: string;
          started_at: string;
          status: Database["public"]["Enums"]["run_status"];
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          input?: Json | null;
          node_id: string;
          node_type: string;
          output?: Json | null;
          run_id: string;
          started_at?: string;
          status?: Database["public"]["Enums"]["run_status"];
          workspace_id: string;
        };
        Update: {
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          input?: Json | null;
          node_id?: string;
          node_type?: string;
          output?: Json | null;
          run_id?: string;
          started_at?: string;
          status?: Database["public"]["Enums"]["run_status"];
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workflow_run_steps_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "workflow_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_run_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflow_run_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflow_run_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflow_run_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workflow_runs: {
        Row: {
          agent_id: string | null;
          automation_id: string | null;
          context: NonNullable<Json>;
          cursor: string[];
          dedupe_key: string | null;
          error: string | null;
          finished_at: string | null;
          id: string;
          is_dry_run: boolean;
          needed_human: boolean;
          pipeline_value_cents: number | null;
          resume_at: string | null;
          started_at: string;
          status: Database["public"]["Enums"]["run_status"];
          trigger_event: string | null;
          trigger_payload: NonNullable<Json>;
          waiting_approval_id: string | null;
          workflow_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          automation_id?: string | null;
          context?: NonNullable<Json>;
          cursor?: string[];
          dedupe_key?: string | null;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          is_dry_run?: boolean;
          needed_human?: boolean;
          pipeline_value_cents?: number | null;
          resume_at?: string | null;
          started_at?: string;
          status?: Database["public"]["Enums"]["run_status"];
          trigger_event?: string | null;
          trigger_payload?: NonNullable<Json>;
          waiting_approval_id?: string | null;
          workflow_id?: string | null;
          workspace_id: string;
        };
        Update: {
          agent_id?: string | null;
          automation_id?: string | null;
          context?: NonNullable<Json>;
          cursor?: string[];
          dedupe_key?: string | null;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          is_dry_run?: boolean;
          needed_human?: boolean;
          pipeline_value_cents?: number | null;
          resume_at?: string | null;
          started_at?: string;
          status?: Database["public"]["Enums"]["run_status"];
          trigger_event?: string | null;
          trigger_payload?: NonNullable<Json>;
          waiting_approval_id?: string | null;
          workflow_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workflow_runs_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_runs_automation_id_fkey";
            columns: ["automation_id"];
            isOneToOne: false;
            referencedRelation: "automations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_runs_waiting_approval_id_fkey";
            columns: ["waiting_approval_id"];
            isOneToOne: false;
            referencedRelation: "approvals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_runs_workflow_id_fkey";
            columns: ["workflow_id"];
            isOneToOne: false;
            referencedRelation: "workflows";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflow_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflow_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflow_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workflows: {
        Row: {
          created_at: string;
          created_by_ai: boolean;
          created_by_user_id: string | null;
          description: string | null;
          graph_json: NonNullable<Json>;
          id: string;
          name: string;
          owner_agent_id: string | null;
          published_graph_json: Json | null;
          status: Database["public"]["Enums"]["workflow_status"];
          trigger_config: NonNullable<Json>;
          trigger_type: string;
          updated_at: string;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by_ai?: boolean;
          created_by_user_id?: string | null;
          description?: string | null;
          graph_json?: NonNullable<Json>;
          id?: string;
          name: string;
          owner_agent_id?: string | null;
          published_graph_json?: Json | null;
          status?: Database["public"]["Enums"]["workflow_status"];
          trigger_config?: NonNullable<Json>;
          trigger_type: string;
          updated_at?: string;
          version?: number;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by_ai?: boolean;
          created_by_user_id?: string | null;
          description?: string | null;
          graph_json?: NonNullable<Json>;
          id?: string;
          name?: string;
          owner_agent_id?: string | null;
          published_graph_json?: Json | null;
          status?: Database["public"]["Enums"]["workflow_status"];
          trigger_config?: NonNullable<Json>;
          trigger_type?: string;
          updated_at?: string;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workflows_created_by_user_id_fkey";
            columns: ["created_by_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflows_owner_agent_id_fkey";
            columns: ["owner_agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflows_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflows_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflows_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workflows_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_invites: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          role: Database["public"]["Enums"]["member_role"];
          token: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          token: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          token?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_invites_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workspace_invites_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workspace_invites_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workspace_invites_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          role: Database["public"]["Enums"]["member_role"];
          title: string | null;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          title?: string | null;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          title?: string | null;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          branding: NonNullable<Json>;
          created_at: string;
          currency: string;
          custom_domain: string | null;
          divisions: NonNullable<Json>;
          id: string;
          integrations: NonNullable<Json>;
          is_demo: boolean;
          locale: string;
          name: string;
          owner_display_name: string | null;
          plan_name: string;
          qualification_questions: NonNullable<Json>;
          quiet_hours: NonNullable<Json>;
          seat_limit: number;
          service_area: NonNullable<Json>;
          settings: NonNullable<Json>;
          slug: string;
          supervisor_mode: Database["public"]["Enums"]["supervisor_mode"];
          suspended_at: string | null;
          terminology: NonNullable<Json>;
          timezone: string;
          trade_preset: string;
          updated_at: string;
          weather: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          branding?: NonNullable<Json>;
          created_at?: string;
          currency?: string;
          custom_domain?: string | null;
          divisions?: NonNullable<Json>;
          id?: string;
          integrations?: NonNullable<Json>;
          is_demo?: boolean;
          locale?: string;
          name: string;
          owner_display_name?: string | null;
          plan_name?: string;
          qualification_questions?: NonNullable<Json>;
          quiet_hours?: NonNullable<Json>;
          seat_limit?: number;
          service_area?: NonNullable<Json>;
          settings?: NonNullable<Json>;
          slug: string;
          supervisor_mode?: Database["public"]["Enums"]["supervisor_mode"];
          suspended_at?: string | null;
          terminology?: NonNullable<Json>;
          timezone?: string;
          trade_preset?: string;
          updated_at?: string;
          weather?: NonNullable<Json>;
        };
        Update: {
          branding?: NonNullable<Json>;
          created_at?: string;
          currency?: string;
          custom_domain?: string | null;
          divisions?: NonNullable<Json>;
          id?: string;
          integrations?: NonNullable<Json>;
          is_demo?: boolean;
          locale?: string;
          name?: string;
          owner_display_name?: string | null;
          plan_name?: string;
          qualification_questions?: NonNullable<Json>;
          quiet_hours?: NonNullable<Json>;
          seat_limit?: number;
          service_area?: NonNullable<Json>;
          settings?: NonNullable<Json>;
          slug?: string;
          supervisor_mode?: Database["public"]["Enums"]["supervisor_mode"];
          suspended_at?: string | null;
          terminology?: NonNullable<Json>;
          timezone?: string;
          trade_preset?: string;
          updated_at?: string;
          weather?: NonNullable<Json>;
        };
        Relationships: [];
      };
    };
    Views: {
      v_automation_stats_month: {
        Row: {
          hours_saved: number | null;
          needed_human: number;
          pipeline_touched_cents: number;
          runs: number;
          success_rate_pct: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      v_overview_kpis: {
        Row: {
          kpis: Json | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          kpis?: never;
          workspace_id?: string | null;
        };
        Update: {
          kpis?: never;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
      v_revenue_won_monthly: {
        Row: {
          division_key: string | null;
          month: string | null;
          value_cents: number | null;
          wins_count: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      v_seat_usage: {
        Row: {
          plan_name: string;
          seat_limit: number;
          seats_used: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          plan_name?: string | null;
          seat_limit?: number | null;
          seats_used?: never;
          workspace_id?: string | null;
        };
        Update: {
          plan_name?: string | null;
          seat_limit?: number | null;
          seats_used?: never;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
      v_supervisor_metrics: {
        Row: {
          agents_total: number | null;
          agents_working: number | null;
          done_on_time_pct: number | null;
          fixed_by_itself: number | null;
          handoffs_today: number | null;
          needs_ok: number | null;
          tasks_in_flight: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agents_total?: never;
          agents_working?: never;
          done_on_time_pct?: never;
          fixed_by_itself?: never;
          handoffs_today?: never;
          needs_ok?: never;
          tasks_in_flight?: never;
          workspace_id?: string | null;
        };
        Update: {
          agents_total?: never;
          agents_working?: never;
          done_on_time_pct?: never;
          fixed_by_itself?: never;
          handoffs_today?: never;
          needs_ok?: never;
          tasks_in_flight?: never;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
      v_value_by_division: {
        Row: {
          division_key: string | null;
          value_cents: number | null;
          wins_count: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_overview_kpis";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_seat_usage";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "v_supervisor_metrics";
            referencedColumns: ["workspace_id"];
          },
          {
            foreignKeyName: "wins_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      ai_usage_by_workspace: {
        Args: { p_from: string; p_to: string };
        Returns: {
          calls: number;
          cost_usd_micros: number;
          input_tokens: number;
          output_tokens: number;
          workspace_id: string;
        }[];
      };
      get_overview_kpis: {
        Args: { p_division?: string; p_workspace_id: string };
        Returns: Json;
      };
      get_sidebar_counts: { Args: { p_workspace_id: string }; Returns: Json };
      has_workspace_role: {
        Args: {
          p_roles: Database["public"]["Enums"]["member_role"][];
          p_workspace_id: string;
        };
        Returns: boolean;
      };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_workspace_member: {
        Args: { p_workspace_id: string };
        Returns: boolean;
      };
      provision_workspace: {
        Args: { p_catalog: Json; p_workspace_id: string };
        Returns: undefined;
      };
      record_inbound: {
        Args: { p_preview: string; p_thread: string };
        Returns: undefined;
      };
      record_invoice_payment: {
        Args: {
          p_amount_cents: number;
          p_external_id: string;
          p_invoice_id: string;
          p_method: string;
          p_received_at?: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      record_outbound: {
        Args: { p_count: boolean; p_preview: string; p_thread: string };
        Returns: number;
      };
      shares_workspace_with: { Args: { p_user_id: string }; Returns: boolean };
      show_limit: { Args: Record<PropertyKey, never>; Returns: number };
      show_trgm: { Args: { "": string }; Returns: string[] };
      workspace_today: { Args: { p_workspace_id: string }; Returns: string };
    };
    Enums: {
      actor_type: "user" | "agent" | "supervisor" | "system" | "contact";
      agent_key:
        | "lead_responder"
        | "nurture"
        | "sequence"
        | "scheduler"
        | "payments"
        | "site_ops"
        | "supplier"
        | "reputation"
        | "supervisor"
        | "custom";
      agent_status: "working" | "needs_you" | "idle" | "paused" | "error";
      approval_kind:
        | "send_message"
        | "late_fee"
        | "discount"
        | "reschedule"
        | "price_change"
        | "purchase_order"
        | "refund"
        | "other";
      approval_status:
        "pending" | "approved" | "declined" | "expired" | "cancelled";
      automation_category:
        "leads" | "nurture_sequences" | "jobs_site" | "money" | "reviews";
      channel_type:
        | "sms"
        | "whatsapp"
        | "email"
        | "voice"
        | "web"
        | "meta"
        | "google"
        | "internal";
      contact_type:
        | "lead"
        | "client"
        | "past_client"
        | "supplier"
        | "subcontractor"
        | "other";
      invoice_status:
        "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void";
      job_status:
        "scheduled" | "in_progress" | "on_hold" | "completed" | "cancelled";
      member_role: "owner" | "admin" | "office" | "field" | "viewer";
      message_direction: "inbound" | "outbound";
      message_status:
        | "queued"
        | "pending_approval"
        | "sent"
        | "delivered"
        | "read"
        | "failed"
        | "cancelled"
        | "draft";
      model_tier: "fast" | "best" | "workspace_default";
      quote_status:
        | "draft"
        | "in_review"
        | "sent"
        | "viewed"
        | "accepted"
        | "declined"
        | "expired";
      run_status:
        | "queued"
        | "running"
        | "waiting"
        | "needs_approval"
        | "succeeded"
        | "failed"
        | "cancelled"
        | "skipped";
      supervisor_mode: "autopilot" | "ask_before_sending" | "paused";
      task_status: "open" | "in_progress" | "done" | "cancelled";
      workflow_status: "draft" | "active" | "paused" | "archived";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      actor_type: ["user", "agent", "supervisor", "system", "contact"],
      agent_key: [
        "lead_responder",
        "nurture",
        "sequence",
        "scheduler",
        "payments",
        "site_ops",
        "supplier",
        "reputation",
        "supervisor",
        "custom",
      ],
      agent_status: ["working", "needs_you", "idle", "paused", "error"],
      approval_kind: [
        "send_message",
        "late_fee",
        "discount",
        "reschedule",
        "price_change",
        "purchase_order",
        "refund",
        "other",
      ],
      approval_status: [
        "pending",
        "approved",
        "declined",
        "expired",
        "cancelled",
      ],
      automation_category: [
        "leads",
        "nurture_sequences",
        "jobs_site",
        "money",
        "reviews",
      ],
      channel_type: [
        "sms",
        "whatsapp",
        "email",
        "voice",
        "web",
        "meta",
        "google",
        "internal",
      ],
      contact_type: [
        "lead",
        "client",
        "past_client",
        "supplier",
        "subcontractor",
        "other",
      ],
      invoice_status: [
        "draft",
        "sent",
        "partially_paid",
        "paid",
        "overdue",
        "void",
      ],
      job_status: [
        "scheduled",
        "in_progress",
        "on_hold",
        "completed",
        "cancelled",
      ],
      member_role: ["owner", "admin", "office", "field", "viewer"],
      message_direction: ["inbound", "outbound"],
      message_status: [
        "queued",
        "pending_approval",
        "sent",
        "delivered",
        "read",
        "failed",
        "cancelled",
        "draft",
      ],
      model_tier: ["fast", "best", "workspace_default"],
      quote_status: [
        "draft",
        "in_review",
        "sent",
        "viewed",
        "accepted",
        "declined",
        "expired",
      ],
      run_status: [
        "queued",
        "running",
        "waiting",
        "needs_approval",
        "succeeded",
        "failed",
        "cancelled",
        "skipped",
      ],
      supervisor_mode: ["autopilot", "ask_before_sending", "paused"],
      task_status: ["open", "in_progress", "done", "cancelled"],
      workflow_status: ["draft", "active", "paused", "archived"],
    },
  },
} as const;
