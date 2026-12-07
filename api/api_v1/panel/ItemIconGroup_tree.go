package panel

import (
	"errors"

	"sun-panel/models"

	"gorm.io/gorm"
)

// maxGroupNestDepth 目录（分组）最大嵌套层数：顶级目录 = 1 层。
// 多层级目录功能的防呆上限，避免出现无法管理的极深层级。
const maxGroupNestDepth = 3

// errCodes returned by validateGroupParent
const (
	errCodeNone            = 0
	errCodeDatabase        = 1200
	errCodeNestTooDeep     = 1203
	errCodeNestSelfOrChild = 1204
	errCodeParentInvalid   = 1205
)

// groupDepth 返回目录所在层级（顶级 = 1）；目录不存在时返回错误。
func groupDepth(db *gorm.DB, userID uint, groupID uint) (int, error) {
	depth := 0
	cursor := groupID
	for cursor != 0 {
		var node models.ItemIconGroup
		if err := db.Select("id", "parent_id").Where("id=? AND user_id=?", cursor, userID).First(&node).Error; err != nil {
			return 0, err
		}
		depth++
		if depth > maxGroupNestDepth+8 {
			// 数据异常（历史脏数据成环）时的保护性退出
			break
		}
		cursor = uint(node.ParentId)
	}
	if depth == 0 {
		depth = 1
	}
	return depth, nil
}

// groupSubtreeHeight 返回以 groupID 为根的子树高度（叶子 = 1）。
func groupSubtreeHeight(db *gorm.DB, userID uint, groupID uint) (int, error) {
	height := 0
	layer := []uint{groupID}
	for len(layer) > 0 {
		height++
		if height > maxGroupNestDepth+8 {
			break
		}
		children := []models.ItemIconGroup{}
		if err := db.Select("id").Where("user_id=? AND parent_id IN ?", userID, layer).Find(&children).Error; err != nil {
			return 0, err
		}
		next := make([]uint, 0, len(children))
		for _, c := range children {
			next = append(next, c.ID)
		}
		layer = next
	}
	if height == 0 {
		height = 1
	}
	return height, nil
}

// validateGroupParent 校验「把 groupID 挂到 parentID 下」是否合法。
// groupID 为 0 表示新建目录。返回错误码，0 表示合法。
func validateGroupParent(db *gorm.DB, userID uint, groupID uint, parentID int, groupType string) int {
	if parentID <= 0 {
		return errCodeNone
	}
	pid := uint(parentID)
	if groupID != 0 && pid == groupID {
		return errCodeNestSelfOrChild
	}

	var parent models.ItemIconGroup
	if err := db.Select("id", "parent_id", "group_type").Where("id=? AND user_id=?", pid, userID).First(&parent).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errCodeParentInvalid
		}
		return errCodeDatabase
	}
	if normalizeGroupType(parent.GroupType) != normalizeGroupType(groupType) {
		return errCodeParentInvalid
	}

	// 沿父链上溯：同时得到父目录层级，并检测「挂到自己子孙下」的环
	parentDepth := 0
	cursor := pid
	for cursor != 0 {
		if groupID != 0 && cursor == groupID {
			return errCodeNestSelfOrChild
		}
		parentDepth++
		if parentDepth > maxGroupNestDepth+8 {
			return errCodeNestSelfOrChild
		}
		var node models.ItemIconGroup
		if err := db.Select("id", "parent_id").Where("id=? AND user_id=?", cursor, userID).First(&node).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errCodeParentInvalid
			}
			return errCodeDatabase
		}
		cursor = uint(node.ParentId)
	}

	subtreeHeight := 1
	if groupID != 0 {
		h, err := groupSubtreeHeight(db, userID, groupID)
		if err != nil {
			return errCodeDatabase
		}
		subtreeHeight = h
	}
	if parentDepth+subtreeHeight > maxGroupNestDepth {
		return errCodeNestTooDeep
	}
	return errCodeNone
}

// collectGroupAndDescendantIds 返回给定目录及其全部子孙目录的 id（去重，含自身）。
func collectGroupAndDescendantIds(db *gorm.DB, userID uint, rootIds []uint) ([]uint, error) {
	seen := make(map[uint]struct{}, len(rootIds))
	result := make([]uint, 0, len(rootIds))
	layer := make([]uint, 0, len(rootIds))
	for _, id := range rootIds {
		if id == 0 {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		result = append(result, id)
		layer = append(layer, id)
	}
	for len(layer) > 0 {
		children := []models.ItemIconGroup{}
		if err := db.Select("id").Where("user_id=? AND parent_id IN ?", userID, layer).Find(&children).Error; err != nil {
			return nil, err
		}
		next := make([]uint, 0, len(children))
		for _, c := range children {
			if _, ok := seen[c.ID]; ok {
				continue
			}
			seen[c.ID] = struct{}{}
			result = append(result, c.ID)
			next = append(next, c.ID)
		}
		layer = next
	}
	return result, nil
}
