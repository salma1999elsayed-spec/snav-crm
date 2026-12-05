/**
 * Shared mapping contract used by several CRM list services (Users, Department,
 * ModuleParameter, Dashboard) to translate an API DTO into a view model.
 *
 * The former generic `ApiBaseService` base class that also lived here targeted a
 * different backend shape (`/api/default/GNavHR/...`) and was never used by any
 * CRM service, so it was removed. Only this interface is still consumed.
 */
export interface IMapperDtoModel<TSource, TDestination> {
  Map(data: TSource): TDestination;
}
