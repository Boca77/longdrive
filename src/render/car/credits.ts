/** Who modelled the cars, which has to be said wherever they are shown. What `tools/cars` made of the models is on the same terms. */
import type { CarId } from '../../vehicle/specs';

export interface Credit {
  title: string;
  by: string;
  /** Its page on Sketchfab, without what all of them begin with. */
  page: string;
  terms: 'by' | 'by-nc' | 'by-nc-sa';
}

/** Nobody but us made the others. */
export const CREDITS: Partial<Record<CarId, Credit>> = {
  rondine: {
    title: 'Ford Mustang John Bowe 1969',
    by: 'vecarz',
    page: 'ford-mustang-john-bowe-1969-wwwvecarzcom-723f3868359b4caa90ec639d27ccf06d',
    terms: 'by',
  },
  cicala: {
    title: 'Abarth 695 Assetto Corse Evoluzione',
    by: 'Ddiaz Design',
    page: '2013-abarth-695-assetto-corse-evoluzione-dc06483462d94954a475dde6d6d9606f',
    terms: 'by-nc-sa',
  },
  saetta: {
    title: 'Lamborghini Aventador Roadster',
    by: 'vecarz',
    page: 'lamborghini-aventador-roadster-wwwvecarzcom-f2d7da886a6840b6a1e9ccc6e09675f4',
    terms: 'by-nc',
  },
  colosso: {
    title: 'Ford F150 Raptor',
    by: 'David_Holiday',
    page: 'ford-f150-raptor-c640e4e7c68545e09a9348494c2c13a1',
    terms: 'by',
  },
  skyline: {
    title: 'Nissan Skyline GTR R34 V-Spec',
    by: 'VTDAT23',
    page: 'nissan-skyline-gtr-r34-v-spec-f9092ec88b334fbcb0f99e1523271aca',
    terms: 'by',
  },
};

export const modelPage = (c: Credit): string => `https://sketchfab.com/3d-models/${c.page}`;
export const termsPage = (c: Credit): string => `https://creativecommons.org/licenses/${c.terms}/4.0/`;
export const termsName = (c: Credit): string => `CC ${c.terms.toUpperCase()} 4.0`;
