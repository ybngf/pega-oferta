# Segurança dos grupos

Menu **Segurança** no painel. Tudo começa só observando: nada é removido ou rejeitado até você ligar.

## Como configurar
1. **Conexões**: a conta que vai agir precisa ser **admin** dos grupos.
2. **Segurança → Grupos**: marque os grupos e clique em **Monitorar**. Só grupos monitorados têm entradas e mensagens analisadas.
3. **Listas e DDI**: números oficiais (whitelist), bloqueados (blacklist, com motivo e validade) e filtro por país, geral ou por grupo.
4. **Configurações**: o que fazer com quem viola uma regra, pedidos de entrada, pico de entradas, intervalo entre ações e alertas pelo WhatsApp (um ou mais números com DDD, separados por vírgula).
5. **Olheira** (opcional): conecte um segundo número em Conexões, coloque-o nos grupos como membro comum e marque o papel "Olheira" na aba Configurações. Ela não envia ofertas, não espelha e não entra na lista de grupos de envio.

Ordem das regras: regra do grupo → regra global → DDI. No mesmo nível, a blacklist vence. Admins do grupo e suas próprias contas nunca sofrem ação automática.

## Permissões em lote
Selecione os grupos, escolha o que mudar, clique em **Simular** e depois em **Aplicar**. As ações entram numa fila, uma por vez, com intervalo aleatório (2 a 5 s por padrão) e até 3 novas tentativas. O botão de pânico liga a aprovação de entrada e redefine os links.

## Limitações (Baileys 7.1.0)
- Não há suporte para **impedir membros de compartilhar o link/QR** nem para **desativar "Enviar histórico de mensagens"**: ajuste no celular.
- A olheira só vê o que o invasor enviar para ela. Se ele a excluir do envio, nada é detectado. Mensagem que ela não consegue decifrar não gera incidente.
- Apagar a mensagem do invasor pela conta admin não foi testado num grupo real.
- O filtro de DDI não decide quando o WhatsApp entrega só o LID (sem telefone): o pedido fica "aguardando você".
- Entradas e pedidos que acontecerem com o serviço desligado não são tratados depois.
- O alerta sai só pelo WhatsApp. Se a conta principal estiver desconectada, o aviso não é enviado.
- O intervalo entre ações reduz, mas não elimina, o risco de o WhatsApp restringir o número.
- Ações ainda na fila continuam depois de reiniciar; um incidente da olheira age na hora, sem fila.
