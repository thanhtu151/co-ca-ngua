// Mô-đun game "Ma Sói Công Sở": luật (GameDef) + giao diện
export { MaSoi, MaSoi as default, deadline, remainingMs, rolesFor, ROLE_TABLE, MAX_SEATS, DAY_CHOICES } from './logic'
export type { MSAction, MSState, FeedItem, Phase, Role, Team, Note } from './logic'
export { MaSoiBoard } from './Board'
export type { MaSoiBoardProps } from './Board'
export { ROLE_INFO, TEAM_NAME } from './look'
