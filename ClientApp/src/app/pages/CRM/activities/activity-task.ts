export interface ActivityTask {
    id?:string;
    subject?: string;
    description?: string;
    comments?: string;
    arabicDescription?: string;
    deliveryDate?: string;
    dueDate?: string;
    assignedTo?: string;
    status?: string;
    priority?: string;
    relatedEntityId?: string;
    relatedEntityType?: string;

}

export interface TaskRequestDto {
    id?: string;
    code?: string;
    description?: string;
    arabicDescription?: string;
    assignedTo?: string;
    deliveryDate?: string;
    taskPriorityId?: string;
    activityId?: string;
    attachedFile?: string;
    attachedFileName?: string;
}
