-- 0016_us_english_labels.sql — move stored default wording to US English.
-- Only exact old defaults change; anything a workspace customized is left alone.
-- Identifiers (table names, stage keys such as new_enquiry, enum values such as 'cancelled') are unchanged.

update pipeline_stages set label = 'New inquiry' where key = 'new_enquiry' and label = 'New enquiry';

update workspaces
set branding = jsonb_set(branding, '{app_subtitle}', '"Control center"')
where branding->>'app_subtitle' = 'Control centre';

update agents
set description = replace(description, 'Replies to new enquiries', 'Replies to new inquiries')
where description like 'Replies to new enquiries%';

update agents
set instructions = replace(instructions, 'first responder for new enquiries', 'first responder for new inquiries')
where instructions like '%first responder for new enquiries%';

-- Node subtitle in the "New lead → qualify → book" template.
update workflows set graph_json = replace(graph_json::text, '"subtitle": "Stage: Enquiry"', '"subtitle": "Stage: Inquiry"')::jsonb
where graph_json::text like '%"subtitle": "Stage: Enquiry"%';
update workflows set published_graph_json = replace(published_graph_json::text, '"subtitle": "Stage: Enquiry"', '"subtitle": "Stage: Inquiry"')::jsonb
where published_graph_json::text like '%"subtitle": "Stage: Enquiry"%';
