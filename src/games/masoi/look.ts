// Màu, tên vai, mô tả (chủ đề văn phòng) cho "Ma Sói Công Sở"
import type { Role, Team } from './logic'

export const INK = '#2f2140'
export const SEAT_TINTS = ['#ffcf8a', '#ffb3c1', '#b8e6c4', '#cdb8f0', '#ffe28a', '#ffc6a8', '#a9d4ff', '#f4d9f0', '#c9f0e4', '#e8dcc6']
export const SEAT_DEEP = ['#e58a1f', '#e2577a', '#2f9a56', '#7a55c4', '#c99a0e', '#e0703a', '#3b82c4', '#b5509e', '#2a9a86', '#8a6a48']
export const SKINS = ['#ffd9b8', '#f3c39a', '#ffe3cc', '#e3aa7f', '#ffd2ad', '#c98d64', '#ffdcc2', '#f0b98e', '#ffe6d1', '#dca27a']
export const HAIRS = ['#4a2f1b', '#2b2233', '#a0522d', '#1e1a24', '#6b3e26', '#d9a441', '#3a2a5a', '#8b4a3a', '#2d2d2d', '#c2603a']

export interface RoleInfo {
  name: string // tên vai (rõ ràng)
  title: string // biệt danh công sở
  desc: string
  night: string // việc ban đêm
  color: string
  soft: string
  team: Team
}

export const ROLE_INFO: Record<Role, RoleInfo> = {
  wolf: {
    name: 'Sói',
    title: 'Sói văn phòng',
    desc: 'Ban ngày giả vờ chăm chỉ, ban đêm cùng đồng bọn "cho nghỉ việc" một đồng nghiệp.',
    night: 'Cùng bầy sói chọn một người để cắn.',
    color: '#d64f5c',
    soft: '#ffd6da',
    team: 'wolf',
  },
  seer: {
    name: 'Tiên tri',
    title: 'Trưởng phòng nhân sự',
    desc: 'Mỗi đêm lật hồ sơ một người để biết họ có phải sói hay không.',
    night: 'Soi hồ sơ một người.',
    color: '#7a55c4',
    soft: '#e6dcfa',
    team: 'village',
  },
  guard: {
    name: 'Bảo vệ',
    title: 'Chú bảo vệ toà nhà',
    desc: 'Mỗi đêm che chở một người (được tự che), nhưng không được che cùng một người hai đêm liền.',
    night: 'Chọn một người để bảo vệ.',
    color: '#3b82c4',
    soft: '#d6e8fb',
    team: 'village',
  },
  witch: {
    name: 'Phù thuỷ',
    title: 'Chị pha chế pantry',
    desc: 'Có một bình cứu và một bình độc cho cả ván. Mỗi đêm biết ai sắp gặp nạn.',
    night: 'Cứu người sắp chết hoặc đầu độc một người.',
    color: '#2f9a56',
    soft: '#d4f2dd',
    team: 'village',
  },
  villager: {
    name: 'Dân làng',
    title: 'Nhân viên chăm chỉ',
    desc: 'Không có chức năng ban đêm. Ban ngày quan sát, thảo luận và bỏ phiếu tìm ra sói.',
    night: 'Ngủ ngon và chờ trời sáng.',
    color: '#c98a1a',
    soft: '#fff0c9',
    team: 'village',
  },
}

export const TEAM_NAME: Record<Team, string> = { wolf: 'Phe Sói', village: 'Phe Dân làng' }
