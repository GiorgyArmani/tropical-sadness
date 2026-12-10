## Skill routing

Cuando lo que pide el usuario coincide con un skill disponible, invócalo con la herramienta Skill. Enruta solo a skills de la lista de skills disponibles de la sesión; para preguntas rápidas o cambios chicos y acotados, responde directo.

Reglas principales:
- Ideas de producto / lluvia de ideas → /office-hours
- QA / probar cómo se comporta el sitio → /qa
- Revisar código / el diff → /review
- Ship / deploy / PR → /ship

No sugieras ni invoques solo otros skills de gstack: corren cuando el usuario los escribe, o cuando un skill que ya está corriendo los llama (`gstack-config set proactive all` enruta todos).

Las reglas del proyecto están en AGENTS.md.

## Juegos

El skill `game-developer` está pensado para Unity/Unreal: úsalo solo como guía de ideas generales de diseño (sensación del control, máquinas de estado, movimiento por tiempo, medir rendimiento). El código sigue el motor propio de `/3d` y las reglas de AGENTS.md.
