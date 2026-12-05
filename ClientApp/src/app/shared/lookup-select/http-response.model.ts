// import { IMapperDtoModel } from '../service/api-base.service';

import { IMapperDtoModel } from "../api-base.service";


export interface GNavResponse<Type> {
  status: number;
  title: string;
  errors: GNavError;
  data: Type;
  lookupsV2: any;
  lookups: any;
}

export interface GNavList<Type> {
  items: Type[];
  pageInfo?: {
    totalPages: number;
    totalItems: number;
    pageIndex: number;
    pageSize: number;
  };
}

export interface GNavError {
  [key: string]: string[];
}

export interface GNavQuery {
  pageSize?: number;
  pageIndex?: number;
  search?: string;
  filters?: QueryFilters;
}

export interface QueryFilters {
  [key: string]: {
    value: string | null;
    level?: number;
    conOp?: number;
    logOp?: number;
  };
}

export interface CountryLookupList {
  flag: string;
  nationality: string;
  Nationality?: string;
  countryCode: string;
  dailPatterns: string;
}

export interface CityLookupList {
  cityName: string;
}

export interface LookupList<T = { [key: string]: string }> {
  id: string;
  text: string;
  kv: T;
}

export interface LookUpResult {
  id: string;
  text: string;
  avatar?: string;
  kv?: any;
}
const camelize = (str: string) => {
  return str
    .replace(/(?:^\w|[A-Z]|\b\w)/g, function (word, index) {
      return index === 0 ? word.toLowerCase() : word.toUpperCase();
    })
    .replace(/\s+/g, '');
};
export const LOCALE_SPLIT_CHAR = '█';
export const getMappedListData = (
  res: GNavResponse<GNavList<any>>,
  options: DtoMappingOptions = new DtoMappingOptions()
): GNavList<any> => {
  // MyCRM's REST routes answer a page flat ({ items, pageInfo }); the old gateway wrapped it ({ data: { items } }).
  // Both are read the same way; an empty answer is an empty list.
  const raw: any = res;
  if (!raw?.data) {
    res = { ...raw, data: Array.isArray(raw?.items) ? raw : { items: [] } };
  }
  res.data.items = res.data.items ?? [];
  if (res.lookupsV2 && res.lookupsV2.length > 0) {
    res.lookupsV2.forEach(
      (lookup: {
        key: string;
        props: string[];
        dic: {
          [key: string]: LookUpResult;
        };
      }) => {
        lookup.props
          .map((k) => camelize(k))
          .map((k) => ({
            idProp: k,
            mapProp: k.endsWith('Id') ? k.slice(0, k.length - 2) : k,
          }))
          .forEach((ks) => {
            res.data.items.forEach((row) => {
              let mval = lookup.dic[row[ks.idProp]];
              if (mval) {
                // mval.text=mval.text?.split(LOCALE_SPLIT_CHAR).shift()??"";
                row[ks.mapProp] = mval;
              } else {
              }
            });
          });
      }
    );
  }
  res.data.items?.forEach((row) => {
    _getMappedSingleData(row, options);
  });
  return res.data;
};
export class DtoMappingOptions {
  constructor(
    private _mergeLocale: boolean = false,
    public mapper?: IMapperDtoModel<any, any>
  ) {}
  get mergeLocale(): boolean {
    return this._mergeLocale;
  }
}
export const getMappedSingleData = (
  res: GNavResponse<any>,
  options: DtoMappingOptions = new DtoMappingOptions()
): any => {
  if (res.lookupsV2 && res.lookupsV2.length > 0) {
    res.lookupsV2.forEach(
      (lookup: {
        key: string;
        props: string[];
        dic: {
          [key: string]: LookUpResult;
        };
      }) => {
        lookup.props
          .map((k) => camelize(k))
          .map((k) => ({
            idProp: k,
            mapProp: k.endsWith('Id') ? k.slice(0, k.length - 2) : k,
          }))
          .forEach((ks) => {
           
              let mval = lookup.dic[res.data[ks.idProp]];
              if (mval) {
                // mval.text=mval.text?.split(LOCALE_SPLIT_CHAR).shift()??"";
                res.data[ks.mapProp] = mval;
              } else {
              }
           
          });
      }
    );
  }
  return _getMappedSingleData(res.data, options);
};
const _getMappedSingleData = (data: any, options: DtoMappingOptions): any => {
  if (options.mergeLocale) {
    let keys: string[] = Object.keys(data);
    keys
      .filter((f) => (data[f] + '').indexOf(LOCALE_SPLIT_CHAR) > -1)
      .forEach((k) => {
        let v = data[k];
        if (v?.indexOf && v.indexOf(LOCALE_SPLIT_CHAR) > -1) {
          data[k] = v.split(LOCALE_SPLIT_CHAR)[0];
          data[k + 'Ar'] = v.split(LOCALE_SPLIT_CHAR)[1];
        }
      });
  }
  if (options.mapper) {
    data = options.mapper.Map(data);
  }
  return data;
};

export const getMappedApiDto = (
  req: any,
  options: DtoMappingOptions = new DtoMappingOptions()
): any => {
  let data = req instanceof FormData ? req : { ...req, getInstance: () => req };
  if (options.mergeLocale) {
    if (data instanceof FormData) {
      let req = data as FormData;
      req.forEach((_v, k, _p) => {
        if (/[A-z0-9]{1,1}Ar$/g.test(k)) {
          req.set(
            k.slice(0, -2),
            req.get(k.slice(0, -2)) + LOCALE_SPLIT_CHAR + req.get(k)
          );
        }
      });
    } else {
      let keys: string[] = Object.keys(data);
      keys
        .filter((f) => /[A-z0-9]{1,1}Ar$/g.test(f))
        .forEach((k) => {
          data[k.slice(0, -2)] =
            data[k.slice(0, -2)] + LOCALE_SPLIT_CHAR + data[k];
        });
    }
  }
  if (options.mapper) {
    return options.mapper.Map(data);
    // console.log("mapper",options.mapper,options.mapper.Map,data,options.mapper.Map(data))
  }
  return data;
};
export interface CommonActionByIdsReqDto {
  ids: string[];
}
