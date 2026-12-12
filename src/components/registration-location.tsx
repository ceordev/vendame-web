"use client";
import {
  countries,
  internationalPhone,
  type RegistrationCountry,
} from "@/lib/registration";

export function RegistrationLocation({
  country,
  setCountry,
  phone,
  setPhone,
  disabled,
  city,
  setCity,
}: {
  country: RegistrationCountry;
  setCountry: (value: RegistrationCountry) => void;
  phone: string;
  setPhone: (value: string) => void;
  disabled: boolean;
  city: string;
  setCity: (value: string) => void;
}) {
  const invalid = !!phone && !internationalPhone(phone, country);
  return (
    <>
      <label>
        País
        <select
          name="country"
          value={country}
          disabled={disabled}
          autoComplete="country"
          onChange={(e) => {
            setCountry(e.target.value as RegistrationCountry);
            setPhone("");
            setCity("");
          }}
        >
          {Object.entries(countries).map(([code, item]) => (
            <option value={code} key={code}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Ciudad
        <select
          key={country}
          name="city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          required
          disabled={disabled}
          autoComplete="address-level2"
        >
          <option value="" disabled>
            Selecciona tu ciudad
          </option>
          {countries[country].cities.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </select>
      </label>
      <div className="phone-fields">
        <label>
          Código de país
          <input
            value={countries[country].dial}
            readOnly
            autoComplete="tel-country-code"
          />
        </label>
        <label>
          Celular
          <input
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            pattern="[0-9]+"
            value={phone}
            onChange={(e) =>
              setPhone(e.target.value.replace(/\D/g, "").slice(0, 15))
            }
            required
            disabled={disabled}
            aria-invalid={invalid}
            aria-describedby="phone-feedback"
          />
        </label>
      </div>
      <p
        id="phone-feedback"
        className={invalid ? "field-error" : "field-hint"}
        aria-live="polite"
      >
        {invalid
          ? `Introduce un celular válido de ${countries[country].name}, sin repetir ${countries[country].dial}.`
          : `Solo números. Guardaremos el celular con el prefijo ${countries[country].dial}.`}
      </p>
    </>
  );
}
